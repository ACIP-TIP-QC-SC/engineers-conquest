import { describe, expect, it } from 'vitest';
import {
  EV_BUILDING_LOST,
  EV_UNIT_READY,
  BS_INSIDE,
  BS_STATE,
  BUILDING_STRIDE,
} from '../../src/sim/base';
import {
  BUILDINGS,
  COMBAT,
  ECONOMY,
  FACTION_CIVIL,
  FACTION_MECHANICAL,
  MAP_OPEN,
  OPEN_GROUND,
  RANK_ELITE,
  RANK_VETERAN,
  UNITS,
  WEAPONS,
  fullHp,
} from '../../src/sim/catalog';
import {
  CMD_ABILITY,
  CMD_ATTACK,
  CMD_GARRISON,
  CMD_MOVE,
  CMD_SELL,
  CMD_STOP,
  CMD_UNLOAD,
  CMD_WAYPOINTS,
  MOVE_ATTACK,
  ORDER_ATTACK,
  ORDER_ATTACK_MOVE,
} from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { FOG_CLEAR, FOG_SEEN, FOG_UNSEEN } from '../../src/sim/fog';
import { B_DONE, B_GONE } from '../../src/sim/placement';
import {
  EV_FIRED,
  EV_PROMOTED,
  EVENT_STRIDE,
  FLAG_ALIVE,
  STATE_INSIDE,
  U_AIMS_AT,
  U_FLAGS,
  U_STATE,
  UNIT_STRIDE,
  World,
  matchConfig,
} from '../../src/sim/world';
import { MAP1 } from './flat-city';

/** Phase 4 step 4A2: crushing, ranks, abilities, garrisons, Field Maintenance and fog of war. */

const unit = (s: string): number => UNITS.findIndex((u) => u.id === s);
const building = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);
const at = (tiles: number): number => F.fromInt(tiles);

/** Open ground with no armies: tests put their own units on it. */
function field(fog = 0): World {
  return new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [FACTION_CIVIL, FACTION_MECHANICAL], {
    kind: 'lab',
    map: MAP_OPEN,
    opponent: 0,
    armies: [[], []],
    fog,
  });
}

/** A base match without the scripted opponent. */
function match(faction = FACTION_CIVIL, fog = 1): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(), [faction, 1 - faction], { kind: 'base', map: 0, opponent: 0, armies: [[], []], fog });
}

function add(w: World, type: string, owner: number, tx: number, ty: number): number {
  const b = w.base! as unknown as { addBuilding(t: number, o: number, x: number, y: number, s: number): number; mapChanged(): void };
  const id = b.addBuilding(building(type), owner, tx, ty, B_DONE);
  b.mapChanged();
  return id;
}

function steps(w: World, n: number): void {
  for (let t = 0; t < n; t++) w.step();
}

function saw(w: World, type: number): boolean {
  for (let e = 0; e < w.eventCount; e++) if (w.events[e * EVENT_STRIDE] === type) return true;
  return false;
}

/** The two must stay the same through a save and 200 more updates. */
function reloads(a: World): void {
  const b = World.fromSave(JSON.parse(JSON.stringify(a.saveState())));
  expect(b.checksum()).toBe(a.checksum());
  steps(a, 200);
  steps(b, 200);
  expect(b.checksum()).toBe(a.checksum());
  expect(b.saveState()).toEqual(a.saveState());
}

describe('crushing', () => {
  function drive(vehicle: string, soldier: string, owner: number): { w: World; v: number; men: number[] } {
    const w = field();
    const v = w.addUnit(0, unit(vehicle), at(50), at(60));
    const men = [0, 1, 2].map((k) => w.addUnit(owner, unit(soldier), at(56 + 2 * k), at(60)));
    for (const m of men) w.hp[m] = 1_000_000; // only being driven over can kill them
    w.applyCommand({ kind: CMD_MOVE, units: [v], x: at(70), y: at(60), mode: 2 });
    steps(w, 260);
    return { w, v, men };
  }

  it('a Compactor kills enemy soldiers it drives over', () => {
    const { w, v, men } = drive('compactor', 'rivetman', 1);
    expect(men.map((m) => w.alive[m])).toEqual([0, 0, 0]);
    expect(w.base!.players[0]!.killed).toBe(3);
    expect(w.worth[v]).toBe(3 * UNITS[unit('rivetman')]!.cost);
  });

  it('but not its own soldiers, and other tanks crush nobody', () => {
    const own = drive('compactor', 'hardhat', 0);
    expect(own.men.map((m) => own.w.alive[m])).toEqual([1, 1, 1]);
    const other = drive('bulwark', 'hardhat', 1);
    expect(other.men.map((m) => other.w.alive[m])).toEqual([1, 1, 1]);
  });

  it('a Compactor standing still crushes nobody', () => {
    const w = field();
    w.addUnit(0, unit('compactor'), at(50), at(60));
    steps(w, 5);
    const m = w.addUnit(1, unit('rivetman'), at(50) + 500, at(60));
    w.hp[m] = 1_000_000;
    steps(w, 30);
    expect(w.alive[m]).toBe(1);
  });
});

describe('ranks', () => {
  it('a unit is promoted by the value of what it destroys, with more HP and damage', () => {
    const w = field();
    const u = w.addUnit(0, unit('hardhat'), at(50), at(60));
    const cost = UNITS[unit('hardhat')]!.cost;
    w.credit(u, 0, cost * 3 - 1);
    expect(w.rank[u]).toBe(0);
    w.credit(u, 0, 1);
    expect(w.rank[u]).toBe(RANK_VETERAN);
    expect(w.hp[u]).toBe(Math.trunc((125 * 110) / 100));
    w.credit(u, 0, cost * 4);
    expect(w.rank[u]).toBe(RANK_ELITE);
    expect(w.hp[u]).toBe(fullHp(unit('hardhat'), RANK_ELITE));

    // 20% more damage, measured on a target that can't die.
    const damage = (rank: number): number => {
      const x = field();
      const a = x.addUnit(0, unit('bulwark'), at(50), at(60));
      const b = x.addUnit(1, unit('compactor'), at(54), at(60));
      x.rank[a] = rank;
      x.hp[b] = 1_000_000;
      for (let t = 0; t < 200 && x.hp[b] === 1_000_000; t++) x.step();
      return 1_000_000 - x.hp[b]!;
    };
    expect(damage(0)).toBe(Math.trunc((95 * 110) / 100));
    expect(damage(RANK_ELITE)).toBe(Math.trunc((95 * 110 * 120) / 10_000));
  });

  it('a real kill earns it: one Compactor makes an Exo Trooper a Veteran', () => {
    const w = field();
    const exo = w.addUnit(0, unit('exoTrooper'), at(50), at(60));
    const tank = w.addUnit(1, unit('compactor'), at(54), at(60));
    w.hp[tank] = 1;
    let promoted = false;
    for (let t = 0; t < 200; t++) {
      w.step();
      promoted ||= saw(w, EV_PROMOTED);
    }
    expect(w.alive[tank]).toBe(0);
    expect(w.rank[exo]).toBe(RANK_VETERAN);
    expect(promoted).toBe(true);
  });

  it('only Elite units heal by themselves, slowly; a new unit starts without a rank', () => {
    const w = field();
    const men = [0, 1, 2].map((k) => w.addUnit(0, unit('hardhat'), at(50 + 3 * k), at(60)));
    men.forEach((m, k) => {
      w.rank[m] = k;
      w.hp[m] = 50;
    });
    steps(w, 150);
    expect([w.hp[men[0]!], w.hp[men[1]!]]).toEqual([50, 50]);
    expect(w.hp[men[2]!]).toBe(50 + 10);
    w.alive[men[2]!] = 0;
    expect(w.addUnit(0, unit('hardhat'), at(50), at(66))).toBe(men[2]);
    expect(w.rank[men[2]!]).toBe(0);
  });
});

describe('abilities', () => {
  it('dug-in Hardhats take a third less damage, still fire, and stay put until told to move', () => {
    const w = field();
    const a = w.addUnit(0, unit('hardhat'), at(50), at(60));
    const b = w.addUnit(0, unit('hardhat'), at(50), at(64));
    w.applyCommand({ kind: CMD_ABILITY, units: [a] });
    expect(w.dug[a]).toBe(1);
    const cannon = WEAPONS[UNITS[unit('bulwark')]!.weapon]!;
    w.hp[a] = 1000;
    w.hp[b] = 1000;
    w.hurtUnit(a, cannon, 100, 1);
    w.hurtUnit(b, cannon, 100, 1);
    expect(1000 - w.hp[b]!).toBe(57);
    expect(1000 - w.hp[a]!).toBe(38);

    // An enemy in range is fired at; one out of range is not chased.
    const near = w.addUnit(1, unit('bulwark'), at(54), at(60));
    w.hp[near] = 1_000_000;
    const x = w.x[a];
    w.hp[a] = 1_000_000;
    steps(w, 60);
    expect(w.hp[near]).toBeLessThan(1_000_000);
    w.x[near] = at(59);
    steps(w, 60);
    expect(w.x[a]).toBe(x);
    // Stop keeps them down; the button again, or a move, gets them up.
    w.applyCommand({ kind: CMD_STOP, units: [a] });
    expect(w.dug[a]).toBe(1);
    w.applyCommand({ kind: CMD_MOVE, units: [a], x: at(45), y: at(60) });
    expect(w.dug[a]).toBe(0);
    w.alive[near] = 0;
    steps(w, 60);
    expect(w.x[a]).toBeLessThan(x! - 2048);
  });

  it('the button digs in whoever still stands, and gets everyone up once all are down', () => {
    const w = field();
    const men = [0, 1, 2].map((k) => w.addUnit(0, unit('hardhat'), at(50 + 2 * k), at(60)));
    w.applyCommand({ kind: CMD_ABILITY, units: [men[0]!] });
    steps(w, COMBAT.digIn.cooldownTicks);
    w.applyCommand({ kind: CMD_ABILITY, units: men });
    expect(men.map((m) => w.dug[m])).toEqual([1, 1, 1]);
    steps(w, COMBAT.digIn.cooldownTicks);
    w.applyCommand({ kind: CMD_ABILITY, units: men });
    expect(men.map((m) => w.dug[m])).toEqual([0, 0, 0]);
  });

  it('Overdrive: 30% faster and quicker to fire for 8 seconds, wearing off 20% of its HP bit by bit, then 30 seconds before the next', () => {
    const run = (quick: boolean): { far: number; shots: number; w: World; u: number } => {
      const w = field();
      const u = w.addUnit(0, unit('bulwark'), at(40), at(60));
      if (quick) w.applyCommand({ kind: CMD_ABILITY, units: [u] });
      w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(100), y: at(60) });
      steps(w, COMBAT.overdrive.ticks - 5);
      const far = w.x[u]! - at(40);
      const x = field();
      const g = x.addUnit(0, unit('strider'), at(40), at(60));
      const foe = x.addUnit(1, unit('bulwark'), at(44), at(60));
      x.hp[foe] = 1_000_000;
      x.hp[g] = 1_000_000;
      if (quick) x.applyCommand({ kind: CMD_ABILITY, units: [g] });
      let shots = 0;
      for (let t = 0; t < COMBAT.overdrive.ticks; t++) {
        x.step();
        for (let e = 0; e < x.eventCount; e++) if (x.events[e * EVENT_STRIDE] === EV_FIRED && x.events[e * EVENT_STRIDE + 1] === g) shots++;
      }
      return { far, shots, w, u };
    };
    const slow = run(false);
    const fast = run(true);
    expect(fast.far / slow.far).toBeGreaterThan(1.2);
    expect(fast.far / slow.far).toBeLessThan(1.4);
    expect(fast.shots / slow.shots).toBeGreaterThan(1.15);
    const { w, u } = fast;
    steps(w, 10);
    expect(w.drive[u]).toBe(0);
    expect(w.hp[u]).toBe(1050 - 210);
    const hp = w.hp[u];
    w.applyCommand({ kind: CMD_ABILITY, units: [u] }); // still cooling down
    expect([w.drive[u], w.hp[u]]).toEqual([0, hp]);
    w.cool[u] = 0;
    w.hp[u] = 100; // too weak to pay for it
    w.applyCommand({ kind: CMD_ABILITY, units: [u] });
    expect([w.drive[u], w.hp[u]]).toEqual([0, 100]);
  });

  it('Overdrive wears HP down evenly, never kills, and holds back Field Maintenance', () => {
    const w = field();
    const u = w.addUnit(0, unit('bulwark'), at(40), at(60));
    const weak = w.addUnit(0, unit('bulwark'), at(50), at(60));
    w.applyCommand({ kind: CMD_ABILITY, units: [u, weak] });
    expect(w.hp[u]).toBe(1050); // nothing up front
    w.hp[weak] = 20; // hit hard right after the start
    steps(w, 60);
    expect(w.hp[u]).toBeGreaterThanOrEqual(1050 - 106);
    expect(w.hp[u]).toBeLessThanOrEqual(1050 - 104);
    steps(w, 60);
    expect([w.hp[u], w.hp[weak], w.alive[weak]]).toEqual([840, 1, 1]);
    steps(w, COMBAT.maintenance.delayTicks - 5);
    expect(w.hp[u]).toBe(840);
    steps(w, 30);
    expect(w.hp[u]).toBeGreaterThan(840);
  });

  it('Demolition Crews go for the nearest enemy building within 12 tiles, and stay put without one', () => {
    const w = match(FACTION_CIVIL, 0);
    const wall = add(w, 'steelPlateWall', 1, 30, 96);
    const plant = add(w, 'combustionPlant', 1, 34, 96);
    const crew = w.addUnit(0, unit('demolitionCrew'), at(28), at(97));
    const other = w.addUnit(0, unit('demolitionCrew'), at(28), at(70));
    w.applyCommand({ kind: CMD_ABILITY, units: [crew, other] });
    expect(w.order[crew]).toBe(ORDER_ATTACK);
    expect(w.orderTarget[crew]).toBe(w.count + plant);
    expect(w.order[other]).not.toBe(ORDER_ATTACK);
    const hp = w.base!.buildings[plant]!.hp;
    for (let t = 0; t < 400 && w.base!.buildings[plant]!.hp === hp; t++) w.step();
    expect(w.base!.buildings[plant]!.hp).toBeLessThan(hp);
    expect(w.base!.standing(wall)).toBe(true);
  });
});

describe('the Pillbox garrison', () => {
  function box(count = 3, type = 'pillbox', who = 'hardhat'): { w: World; id: number; men: number[] } {
    const w = match(type === 'pillbox' ? FACTION_CIVIL : FACTION_MECHANICAL, 0);
    const id = add(w, type, 0, 30, 96);
    const men = Array.from({ length: count }, (_, k) => w.addUnit(0, unit(who), at(27) - (k >> 3) * 600, at(93) + (k % 8) * 700));
    return { w, id, men };
  }

  it.each([
    ['pillbox', 'hardhat', 12],
  ])('%s: takes %s, %i at most; they leave the map and can be told nothing until they come out', (type, who, room) => {
    const { w, id, men } = box(room + 1, type, who);
    const crew = w.addUnit(0, unit('compactor'), at(28), at(103));
    w.applyCommand({ kind: CMD_GARRISON, units: [...men, crew], target: id });
    // On the way, the screen knows which building they are going into (it turns blue).
    const going = new Int32Array(w.count * UNIT_STRIDE);
    w.writeUnits(going, 0);
    expect(men.filter((m) => going[m * UNIT_STRIDE + U_AIMS_AT] === w.count + id)).toHaveLength(room);
    steps(w, 400);
    const inside = w.base!.garrisonOf(id);
    expect(inside).toHaveLength(room);
    expect(inside.every((u) => men.includes(u))).toBe(true);
    expect(w.base!.writeBuildings()[id * BUILDING_STRIDE + BS_INSIDE]).toBe(room);
    const out = new Int32Array(w.count * UNIT_STRIDE);
    w.writeUnits(out, 0);
    expect(out[inside[0]! * UNIT_STRIDE + U_STATE]! & STATE_INSIDE).toBeTruthy();
    // One more is refused; the ones inside ignore orders.
    const left = men.find((m) => !inside.includes(m))!;
    w.applyCommand({ kind: CMD_GARRISON, units: [left], target: id });
    w.applyCommand({ kind: CMD_MOVE, units: inside, x: at(40), y: at(97) });
    steps(w, 100);
    expect(w.base!.garrisonOf(id)).toEqual(inside);
    w.applyCommand({ kind: CMD_UNLOAD, units: [], target: id });
    expect(w.base!.garrisonOf(id)).toEqual([]);
    expect(new Set(inside.map((u) => `${w.x[u]},${w.y[u]}`)).size).toBe(room); // not on top of each other
    steps(w, 10);
    for (const u of inside) {
      expect(w.map.isBlocked(w.x[u]! >> 10, w.y[u]! >> 10)).toBe(false);
      expect(w.inside[u]).toBe(-1);
    }
  });

  it('they add their fire, can not be hit, and earn ranks', () => {
    const { w, id, men } = box();
    w.applyCommand({ kind: CMD_GARRISON, units: men.slice(0, 2), target: id });
    w.alive[men[2]!] = 0;
    steps(w, 200);
    const foe = w.addUnit(1, unit('rivetman'), at(35), at(97));
    w.hp[foe] = 100_000;
    const shots = new Map<number, number>();
    for (let t = 0; t < 150; t++) {
      w.step();
      for (let e = 0; e < w.eventCount; e++) {
        const o = e * EVENT_STRIDE;
        if (w.events[o] === EV_FIRED) shots.set(w.events[o + 1]!, (shots.get(w.events[o + 1]!) ?? 0) + 1);
      }
    }
    for (const u of [men[0]!, men[1]!, -1 - id]) expect(shots.get(u) ?? 0, String(u)).toBeGreaterThan(5);
    expect([w.hp[men[0]!], w.hp[men[1]!]]).toEqual([125, 125]);
    // The enemy fires at the Pillbox, not at them.
    expect(w.base!.buildings[id]!.hp).toBeLessThan(BUILDINGS[building('pillbox')]!.hp);
  });

  it('they step out when it is sold or destroyed', () => {
    for (const how of ['sell', 'destroy']) {
      const { w, id, men } = box();
      w.applyCommand({ kind: CMD_GARRISON, units: men.slice(0, 2), target: id });
      steps(w, 200);
      expect(w.base!.garrisonOf(id)).toHaveLength(2);
      if (how === 'sell') w.applyCommand({ kind: CMD_SELL, units: [], target: id });
      else {
        w.base!.buildings[id]!.hp = 1;
        w.base!.hurtBuilding(id, WEAPONS[UNITS[unit('bulwark')]!.weapon]!, 100, 1);
      }
      expect(w.base!.standing(id)).toBe(false);
      steps(w, 20);
      expect(men.slice(0, 2).map((m) => [w.alive[m], w.inside[m]])).toEqual([[1, -1], [1, -1]]);
    }
  });
});

describe('patrols', () => {
  const patrol = (w: World, units: number[]): void =>
    w.applyCommand({ kind: CMD_WAYPOINTS, units, points: [at(60), at(60), at(60), at(90), at(30), at(90), at(30), at(60)], loop: 1 });

  it('stops to deal with an enemy, then carries on with the round', () => {
    const w = field();
    const us = [0, 1, 2, 3].map((k) => w.addUnit(0, unit('compactor'), at(30 + 2 * k), at(60)));
    // Out of the way of the route, but in sight of it, and tough enough to last.
    const foe = w.addUnit(1, unit('scrapCrawler'), at(48), at(53));
    w.hp[foe] = 3000;
    patrol(w, us);
    let met = -1;
    for (let t = 0; t < 600 && met < 0; t++) {
      w.step();
      if (us.some((u) => w.target[u] === foe)) met = t;
    }
    expect(met).toBeGreaterThan(0);
    steps(w, 20);
    let farthest = 0;
    let killed = false;
    for (let t = 0; t < 900 && !killed; t++) {
      w.step();
      killed = !w.alive[foe];
      for (const u of us) farthest = Math.max(farthest, F.distance(w.x[u]!, w.y[u]!, w.x[foe]!, w.y[foe]!));
    }
    expect(killed).toBe(true);
    expect(farthest).toBeLessThan(at(15)); // nobody drove on without the others
    // Afterwards they go on to the far corner.
    let corner = false;
    for (let t = 0; t < 1500 && !corner; t++) {
      w.step();
      corner = us.every((u) => F.distance(w.x[u]!, w.y[u]!, at(60), at(90)) < at(5));
    }
    expect(corner).toBe(true);
  });

  it('is not lured far away by an enemy that runs', () => {
    const w = field();
    const u = w.addUnit(0, unit('strider'), at(30), at(60));
    const foe = w.addUnit(1, unit('scrapCrawler'), at(40), at(55));
    w.hp[foe] = 1_000_000;
    patrol(w, [u]);
    let away = 0;
    for (let t = 0; t < 900; t++) {
      if (w.target[u] === foe) w.y[foe] = Math.max(at(3), w.y[foe]! - 300);
      w.step();
      away = Math.max(away, at(60) - w.y[u]!);
    }
    expect(away).toBeLessThan(at(COMBAT.patrol.leash >> 10));
    expect(w.y[u]).toBeGreaterThan(at(55));
  });

  it.each([MAP_OPEN, 0])('drives smoothly, without shaking (map %i)', (map) => {
    const w = new World(3, ECONOMY.unitCap, 'match', map === MAP_OPEN ? matchConfig(CONFIG, OPEN_GROUND) : matchConfig(), [0, 1], { kind: 'lab', map, opponent: 0, armies: [[], []], fog: 0 });
    const us = Array.from({ length: 6 }, (_, k) => {
      const [x, y] = w.snapToReachable(at(40) + (k % 3) * 1900, at(40) + Math.trunc(k / 3) * 1900)!;
      return w.addUnit(0, unit('strider'), x, y);
    });
    w.applyCommand({ kind: CMD_WAYPOINTS, units: us, points: [at(70), at(45), at(70), at(75), at(40), at(70)], loop: 1 });
    // A twitch: the hull turns one way, and the other way in the next update or two.
    const last = us.map((u) => w.hull[u]!);
    const turn = us.map(() => 0);
    let twitches = 0;
    for (let t = 0; t < 1200; t++) {
      w.step();
      us.forEach((u, k) => {
        const d = ((w.hull[u]! - last[k]! + 6144) & 4095) - 2048;
        last[k] = w.hull[u]!;
        if (Math.abs(d) <= 40) return;
        if (d * turn[k]! < 0) twitches++;
        turn[k] = d;
      });
    }
    // Before 0.9.1: 60 on open ground, 713 between the buildings.
    expect(twitches).toBeLessThan(map === MAP_OPEN ? 6 : 260);
  });
});

describe('Mechanical garrison', () => {
  it('has none: soldiers told to go into a Rotary Cannon Turret stay out', () => {
    expect(BUILDINGS.filter((b) => b.faction === FACTION_MECHANICAL && b.garrison > 0)).toEqual([]);
    const w = match(FACTION_MECHANICAL, 0);
    const id = add(w, 'rotaryCannonTurret', 0, 30, 96);
    const u = w.addUnit(0, unit('rivetman'), at(27), at(97));
    w.applyCommand({ kind: CMD_GARRISON, units: [u], target: id });
    steps(w, 100);
    expect(w.inside[u]).toBe(-1);
  });
});

describe('Field Maintenance', () => {
  it('mends Mechanical vehicles and mechs all the way, for free, after 10 seconds without fighting; no soldiers, no Civil tanks', () => {
    const w = field();
    const list = ['bulwark', 'strider', 'scrapCrawler', 'exoTrooper', 'compactor'];
    const us = list.map((s, k) => w.addUnit(0, unit(s), at(40 + 4 * k), at(60)));
    for (const u of us) w.hp[u] = 10;
    steps(w, COMBAT.maintenance.delayTicks - 3);
    expect(us.map((u) => w.hp[u])).toEqual([10, 10, 10, 10, 10]);
    steps(w, 15 * 10);
    expect(w.hp[us[0]!]).toBeGreaterThan(150); // 1.5% a second
    expect(w.hp[us[0]!]).toBeLessThan(182);
    steps(w, 15 * 105);
    expect(us.map((u, k) => w.hp[u] === UNITS[unit(list[k]!)]!.hp)).toEqual([true, true, true, false, false]);
    expect([w.hp[us[3]!], w.hp[us[4]!]]).toEqual([10, 10]);
    expect(w.base!.players[0]!.cScrap).toBe(0);
  });

  it('attacking stops it, for 10 seconds after the last shot', () => {
    const w = field();
    const u = w.addUnit(0, unit('bulwark'), at(40), at(60));
    const foe = w.addUnit(1, unit('hardhat'), at(43), at(60));
    w.hp[u] = 500;
    w.hp[foe] = 1_000_000;
    let shots = 0;
    for (let t = 0; t < 300; t++) {
      w.reload[foe] = 100; // it never fires back
      w.step();
      for (let e = 0; e < w.eventCount; e++) if (w.events[e * EVENT_STRIDE] === EV_FIRED) shots++;
    }
    expect(shots).toBeGreaterThan(3);
    expect(w.hp[u]).toBe(500);
    // The fight is over: it waits, then mends, and stops with the next shot.
    w.alive[foe] = 0;
    steps(w, COMBAT.maintenance.delayTicks - 30);
    expect(w.hp[u]).toBe(500);
    steps(w, 90);
    expect(w.hp[u]).toBeGreaterThan(500);
    const next = w.addUnit(1, unit('hardhat'), at(43), at(60));
    w.hp[next] = 1_000_000;
    w.reload[next] = 10_000;
    for (let t = 0; t < 60 && w.tick - w.fought[u]! > 1; t++) w.step();
    const hp = w.hp[u];
    steps(w, 60);
    expect(w.hp[u]).toBe(hp);
  });

  it('being hit starts the wait again', () => {
    const w = field();
    const u = w.addUnit(0, unit('bulwark'), at(40), at(60));
    w.hp[u] = 500;
    const rifle = WEAPONS[UNITS[unit('hardhat')]!.weapon]!;
    for (let t = 0; t < 400; t++) {
      if (t % 100 === 0) w.hurtUnit(u, rifle, 100, 1);
      w.step();
    }
    expect(w.hp[u]).toBeLessThan(500);
  });

  it('turrets mend too, other buildings do not', () => {
    const w = match(FACTION_MECHANICAL, 0);
    const turret = add(w, 'rotaryCannonTurret', 0, 30, 96);
    const plant = add(w, 'combustionPlant', 0, 30, 90);
    const [t, p] = [w.base!.buildings[turret]!, w.base!.buildings[plant]!];
    t.hp = 100;
    p.hp = 100;
    steps(w, 1700);
    expect(t.hp).toBe(BUILDINGS[t.type]!.hp);
    expect(p.hp).toBe(100);
  });
});

describe('routes know only what their side has seen', () => {
  const wall = (w: World, owner: number, tx: number, from: number, to: number): number[] => {
    const b = w.base! as unknown as { addBuilding(t: number, o: number, x: number, y: number, s: number): number; mapChanged(owner: number): void };
    const ids: number[] = [];
    for (let y = from; y <= to; y++) ids.push(b.addBuilding(building(owner ? 'steelPlateWall' : 'concreteWall'), owner, tx, y, B_DONE));
    b.mapChanged(owner);
    return ids;
  };
  const soldier = ['hardhat', 'rivetman'];

  for (const side of [0, 1]) {
    it(`${side ? 'the computer' : 'the player'}: a hidden wall changes nothing until it is seen, then units go round it`, () => {
      const far = field(1);
      const near = field(1);
      const ids = wall(near, 1 - side, 60, 50, 70);
      const worlds = [far, near].map((w) => {
        const men = [0, 1, 2, 3, 4, 5].map((k) => w.addUnit(side, unit(soldier[side]!), at(30), at(57) + k * 1100));
        if (side) w.attackMove(men, at(90), at(60));
        else w.applyCommand({ kind: CMD_MOVE, units: men, x: at(90), y: at(60) });
        return { w, men };
      });
      const spots = ({ w, men }: { w: World; men: number[] }): number[] => men.flatMap((u) => [w.x[u]!, w.y[u]!, w.hull[u]!]);
      const seen = (): boolean => ids.some((id) => near.base!.known(id, side));
      let same = 0;
      for (; same < 2000 && !seen(); same++) {
        expect(spots(worlds[1]!)).toEqual(spots(worlds[0]!));
        far.step();
        near.step();
      }
      expect(same).toBeGreaterThan(60); // they had walked a good way by then
      expect(same).toBeLessThan(2000);
      steps(near, 1500);
      for (const u of worlds[1]!.men) expect(near.x[u]!).toBeGreaterThan(at(80));
    });
  }

  it('without fog the way round is planned from the start', () => {
    const w = field(0);
    wall(w, 1, 60, 50, 90);
    const u = w.addUnit(0, unit('hardhat'), at(40), at(60));
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(80), y: at(60) });
    steps(w, 60);
    expect(w.y[u]!).toBeLessThan(at(59));
  });

  it('a wall that fell unseen is still gone round until someone sees the gap, also after a reload', () => {
    const w = field(1);
    const b = w.base! as unknown as { removeBuilding(id: number): void };
    const ids = wall(w, 1, 60, 56, 64);
    const scout = w.addUnit(0, unit('hardhat'), at(55), at(60));
    steps(w, 6);
    expect(ids.every((id) => w.base!.known(id, 0))).toBe(true);
    w.x[scout] = at(20);
    w.y[scout] = at(20);
    steps(w, 6);
    for (const id of ids) b.removeBuilding(id);
    const cell = w.map.cellAt(at(60) + F.HALF, at(60) + F.HALF);
    expect(w.map.blocked[cell]).toBe(0);
    expect(w.viewOf(0).blocked[cell]).toBe(1);
    expect(w.viewOf(1).blocked[cell]).toBe(0);
    reloads(w);
    w.x[scout] = at(55);
    w.y[scout] = at(60);
    steps(w, 6);
    expect(w.viewOf(0).blocked[cell]).toBe(0);
  });

  it('enemies standing out of sight do not bend a route', () => {
    const spots = [0, 12].map((n) => {
      const w = field(1);
      const u = w.addUnit(0, unit('hardhat'), at(30), at(60));
      for (let k = 0; k < n; k++) w.addUnit(1, unit('rivetman'), at(75), at(57) + k * 600);
      steps(w, 30);
      w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(90), y: at(60) });
      steps(w, 100);
      return [w.x[u], w.y[u], w.hull[u]];
    });
    expect(spots[1]).toEqual(spots[0]);
  });
});

describe('fog of war', () => {
  const [ex, ey] = MAP1.hq[1];

  it('a match starts with only your own base in sight, for both sides', () => {
    const w = match();
    const [hx, hy] = MAP1.hq[0];
    const mine = w.writeFog(0);
    const size = w.map.width;
    expect(mine[hy * size + hx]).toBe(FOG_CLEAR);
    expect(mine[ey * size + ex]).toBe(FOG_UNSEEN);
    expect(w.writeFog(1)[hy * size + hx]).toBe(FOG_UNSEEN);
    expect(w.writeFog(1)[ey * size + ex]).toBe(FOG_CLEAR);
    // The screen gets none of the enemy's buildings or units.
    const b = w.base!.writeBuildings(0);
    w.base!.buildings.forEach((x, id) => expect(b[id * BUILDING_STRIDE + BS_STATE]).toBe(x.owner === 0 ? B_DONE : B_GONE));
    const out = new Int32Array(w.count * UNIT_STRIDE);
    w.writeUnits(out, 0);
    for (let i = 0; i < w.count; i++) if (w.alive[i] && w.team[i] === 1) expect(out[i * UNIT_STRIDE + U_FLAGS]! & FLAG_ALIVE).toBe(0);
  });

  it('a scout shows enemy buildings, which stay on the screen as last seen after it leaves', () => {
    const w = match();
    const b = w.base!;
    const hq = b.buildings.findIndex((x) => x.owner === 1);
    const state = (id: number): number => b.writeBuildings(0)[id * BUILDING_STRIDE + BS_STATE]!;
    const u = w.addUnit(0, unit('hardhat'), at(ex + 1), at(ey + 9));
    w.hp[u] = 1_000_000;
    steps(w, 6);
    expect(state(hq)).toBe(B_DONE);
    expect(b.known(hq, 0)).toBe(true);
    // Gone from there: the HQ is remembered, and its ground is "seen before".
    w.x[u] = at(20);
    w.y[u] = at(100);
    steps(w, 6);
    expect(b.inSight(hq, 0)).toBe(false);
    expect(state(hq)).toBe(B_DONE);
    expect(w.writeFog(0)[(ey + 1) * w.map.width + ex + 1]).toBe(FOG_SEEN);
    // Another building falls unseen: still shown, until someone looks.
    const plant = add(w, 'generatorYard', 1, ex - 3, ey + 6);
    w.x[u] = at(ex - 3);
    w.y[u] = at(ey + 10);
    steps(w, 6);
    expect(state(plant)).toBe(B_DONE);
    w.x[u] = at(20);
    w.y[u] = at(100);
    steps(w, 6);
    b.buildings[plant]!.hp = 1;
    b.hurtBuilding(plant, WEAPONS[UNITS[unit('bulwark')]!.weapon]!, 100, 0);
    expect(state(plant)).toBe(B_DONE);
    // Attacking the memory sends them to look.
    w.applyCommand({ kind: CMD_ATTACK, units: [u], building: plant });
    expect(w.order[u]).toBe(ORDER_ATTACK_MOVE);
    w.x[u] = at(ex - 3);
    w.y[u] = at(ey + 10);
    steps(w, 6);
    expect(state(plant)).toBe(B_GONE);
  });

  it('nobody fires at, or can be told to attack, what their side does not see', () => {
    const w = field(1);
    const a = w.addUnit(0, unit('compactor'), at(40), at(60));
    const b = w.addUnit(1, unit('bulwark'), at(53), at(60));
    steps(w, 6);
    const team = (t: number, u: number): boolean => w.sees(t, w.x[u]!, w.y[u]!);
    expect([team(0, b), team(1, a)]).toEqual([false, false]);
    w.applyCommand({ kind: CMD_ATTACK, units: [a], target: b });
    expect(w.order[a]).not.toBe(ORDER_ATTACK);
    // A friend who sees it is enough: sight is shared.
    const eyes = w.addUnit(0, unit('hardhat'), at(53), at(67));
    steps(w, 6);
    expect(team(0, b)).toBe(true);
    w.applyCommand({ kind: CMD_ATTACK, units: [a], target: b });
    expect(w.order[a]).toBe(ORDER_ATTACK);
    // Lost again: it goes to look where the target was.
    w.alive[eyes] = 0;
    w.x[b] = at(100);
    steps(w, 6);
    expect(w.order[a]).toBe(ORDER_ATTACK_MOVE);
  });

  it('every unit that fires at the ground sees as far as it can fire, and so does every defense', () => {
    for (const u of UNITS) if (u.weapon >= 0 && u.index > 0) expect(at(u.sight), u.id).toBeGreaterThan(WEAPONS[u.weapon]!.range);
    for (const b of BUILDINGS) if (b.weapon >= 0) expect(at(b.sight), b.id).toBeGreaterThan(WEAPONS[b.weapon]!.range + (Math.max(b.w, b.h) * F.ONE) / 2);
  });

  it('a minimap tower sees far, but only with enough power', () => {
    const w = match();
    add(w, 'generatorYard', 0, 30, 90);
    add(w, 'surveyTower', 0, 30, 96);
    const seen = (): number => w.writeFog(0).filter((v) => v === FOG_CLEAR).length;
    w.base!.players[0]!.powerMade = 100;
    steps(w, 6);
    const wide = seen();
    w.base!.players[0]!.powerUsed = 1000;
    steps(w, 5);
    expect(wide - seen()).toBeGreaterThan(500);
  });

  it('the screen hears nothing of what happens out of sight', () => {
    const w = match();
    let hidden = 0;
    const types = new Set<number>();
    const barracks = w.base!.buildings.findIndex((b) => b.owner === 1 && BUILDINGS[b.type]!.role === 'barracks');
    w.base!.buildings[barracks]!.queue.push(unit('rivetman'));
    for (let t = 0; t < 200; t++) {
      w.step();
      const all = w.eventCount;
      const mine = w.eventsFor(0);
      hidden += all - mine.length / EVENT_STRIDE;
      for (let e = 0; e < mine.length; e += EVENT_STRIDE) types.add(mine[e]!);
    }
    expect(hidden).toBeGreaterThan(0);
    expect(types.has(EV_UNIT_READY)).toBe(false);
    expect(types.has(EV_BUILDING_LOST)).toBe(false);
  });

  it('the computer goes for the HQ until it has seen other buildings', () => {
    const w = new World(1, ECONOMY.unitCap, 'match', matchConfig(), [0, 1]);
    const b = w.base! as unknown as { computerTarget(p: number, x: number, y: number): number };
    const hq = w.base!.buildings.findIndex((x) => x.owner === 0);
    const near = add(w, 'generatorYard', 0, 40, 90);
    expect(b.computerTarget(1, w.base!.aiGatherX[1]!, w.base!.aiGatherY[1]!)).toBe(hq);
    const spy = w.addUnit(1, unit('rivetman'), at(43), at(90));
    w.hp[spy] = 1_000_000;
    steps(w, 6);
    expect(b.computerTarget(1, w.base!.aiGatherX[1]!, w.base!.aiGatherY[1]!)).toBe(near);
  });

  it('two armies in the fog find each other and fight to the end, whoever attacks', () => {
    for (const attack of [0, 1]) {
      const w = new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [0, 1], {
        kind: 'lab',
        map: MAP_OPEN,
        opponent: attack,
        armies: [[[unit('hardhat'), 20]], [[unit('rivetman'), 6]]],
        fog: 1,
      });
      const mine = [...Array(w.count).keys()].filter((i) => w.alive[i] && w.team[i] === 0);
      const foe = [...Array(w.count).keys()].find((i) => w.alive[i] && w.team[i] === 1)!;
      if (!attack) w.applyCommand({ kind: CMD_MOVE, units: mine, x: w.x[foe]!, y: w.y[foe]!, mode: MOVE_ATTACK });
      for (let t = 0; t < 1500 && w.base!.winner < 0; t++) w.step();
      expect(w.base!.winner).toBe(0);
    }
  });
});

describe('saving the battle systems', () => {
  it('ranks, digging in, Overdrive, garrisons and fog all reload exactly', () => {
    const w = match();
    const id = add(w, 'pillbox', 0, 30, 96);
    const men = [0, 1, 2, 3].map((k) => w.addUnit(0, unit('hardhat'), at(27), at(94 + k)));
    const mech = w.addUnit(0, unit('strider'), at(26), at(99));
    const foe = w.addUnit(1, unit('bulwark'), at(37), at(99));
    w.applyCommand({ kind: CMD_GARRISON, units: men.slice(0, 2), target: id });
    w.applyCommand({ kind: CMD_ABILITY, units: [men[2]!, mech] });
    w.credit(men[3]!, 0, 100_000);
    steps(w, 70);
    expect(w.base!.garrisonOf(id)).toHaveLength(2);
    expect(w.alive[foe]).toBe(1);
    expect(w.drive[mech]).toBeGreaterThan(0);
    reloads(w);
  });
});
