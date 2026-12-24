import { describe, expect, it } from 'vitest';
import { EVENT_STRIDE, EV_PULSE, STATE_OFF, STATE_PLATED, STATE_SLOWED, UNIT_STRIDE, U_STATE, WRECK_STRIDE, World, matchConfig } from '../../src/sim/world';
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
  UPGRADE_ARMOR,
  UPGRADE_FIRE,
  UPGRADE_SPEED,
  WEAPONS,
} from '../../src/sim/catalog';
import { CMD_ABILITY, CMD_BUILD_WALL, CMD_MOVE, CMD_QUEUE, CMD_RESEARCH } from '../../src/sim/commands';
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

describe('the Bastion Cannon', () => {
  const t = BUILDINGS[building('bastionCannon')]!;
  const gun = WEAPONS[t.weapon]!;
  /** A Bastion Cannon with power, and its middle in tiles. */
  function fort(): { w: World; id: number; cx: number; cy: number } {
    const w = match([FACTION_CIVIL, FACTION_MECHANICAL]);
    const [x, y] = near(w, 12, 0);
    add(w, 'generatorYard', 0, ...near(w, -5, 0));
    return { w, id: add(w, 'bastionCannon', 0, x, y), cx: x + 1, cy: y + 1 };
  }

  it('reaches a fifth farther than before 0.31.0, and sees that far', () => {
    expect(gun.range).toBe(Math.trunc((13 * F.ONE * 12) / 10));
    const { w, id, cx, cy } = fort();
    const far = quiet(w, 1, 'bulwark', cx + 1 + 15.3, cy);
    steps(w, 30);
    expect(w.base!.buildings[id]!.target).toBe(far);
  });

  it('never fires at what stands close to it, and takes the next one outside that circle instead', () => {
    const { w, id, cx, cy } = fort();
    const close = quiet(w, 1, 'bulwark', cx + 1 + 2, cy);
    const hp = w.hp[close]!;
    steps(w, 200);
    expect(w.base!.buildings[id]!.target).toBe(-1);
    expect(w.hp[close]).toBe(hp);
    const next = quiet(w, 1, 'bulwark', cx + 1 + 6, cy);
    steps(w, 200);
    expect(w.base!.buildings[id]!.target).toBe(next);
    expect(w.hp[next]!).toBeLessThan(hp);
    expect(w.hp[close]).toBe(hp);
    // It drives in under the gun: the gun lets go of it.
    w.x[next] = at(cx);
    w.y[next] = at(cy + 1 + 2.5);
    steps(w, 2);
    expect(w.base!.buildings[id]!.target).toBe(-1);
  });

  it('is the only one with such a circle', () => {
    expect(WEAPONS.filter((x) => x.minRange > 0)).toEqual([gun]);
  });
});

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

describe('the Concrete Pumper', () => {
  it('slows every enemy in its spray to half speed for 5 seconds, and not its own side', () => {
    const w = field([FACTION_CIVIL, FACTION_MECHANICAL]);
    const p = w.addUnit(0, unit('concretePumper'), at(60), at(60));
    const friend = quiet(w, 0, 'compactor', 65.5, 60);
    const foes = [quiet(w, 1, 'strider', 63.8, 60.8), quiet(w, 1, 'strider', 63.8, 59.2)];
    for (let t = 0; t < 60 && !(state(w, foes[0]!) & STATE_SLOWED); t++) w.step();
    expect(foes.map((u) => state(w, u) & STATE_SLOWED)).toEqual([STATE_SLOWED, STATE_SLOWED]);
    expect(state(w, friend) & STATE_SLOWED).toBe(0);
    w.reload[p] = 1_000_000;
    const slow = weaponOf('concretePumper').slow;
    expect(slow).toBe(75);
    steps(w, slow + 30);
    expect(state(w, foes[0]!) & STATE_SLOWED).toBe(0);
  });

  it('a slowed unit drives at half its speed', () => {
    const run = (slowed: boolean): number => {
      const w = field([FACTION_MECHANICAL, FACTION_CIVIL]);
      const u = quiet(w, 0, 'strider', 60, 60);
      w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(90), y: at(60) });
      steps(w, 30);
      const x = w.x[u]!;
      if (slowed) w.slowed[u] = w.tick + 60;
      steps(w, 45);
      return w.x[u]! - x;
    };
    const most = 45 * UNITS[unit('strider')]!.speed;
    expect(run(true) / most).toBeCloseTo(0.5, 1);
    expect(run(false) / most).toBeGreaterThan(0.6);
  });

  it('patches the nearest damaged building or wall of its side for free when it has nothing to fire at', () => {
    const w = match([FACTION_CIVIL, FACTION_MECHANICAL]);
    const [x, y] = near(w, 10, 0);
    const wall = add(w, 'concreteWall', 0, x, y);
    w.base!.buildings[wall]!.hp = 100;
    w.addUnit(0, unit('concretePumper'), at(x + 2.5), at(y + 0.5));
    const scrap = w.base!.players[0]!.cScrap;
    steps(w, 15 * 4 + 5);
    expect(w.base!.buildings[wall]!.hp).toBeGreaterThanOrEqual(100 + 4 * UNITS[unit('concretePumper')]!.patch);
    steps(w, 15 * 20);
    expect(w.base!.buildings[wall]!.hp).toBe(BUILDINGS[building('concreteWall')]!.hp);
    expect(w.base!.players[0]!.cScrap).toBe(scrap);
  });
});

describe('wrecks and the Recovery Rig', () => {
  /** Destroys unit u at once. */
  const destroy = (w: World, u: number): void => w.kill(u, 1 - w.team[u]!, -1);

  it('vehicles leave wrecks that rot away after a minute; soldiers leave none', () => {
    const w = field([FACTION_MECHANICAL, FACTION_CIVIL]);
    quiet(w, 0, 'rivetman', 40, 40);
    quiet(w, 1, 'hardhat', 80, 80);
    destroy(w, quiet(w, 1, 'hardhat', 60, 60));
    expect(w.writeWrecks().length).toBe(0);
    destroy(w, quiet(w, 1, 'compactor', 62, 60));
    expect([...w.writeWrecks()]).toEqual([at(62), at(60), unit('compactor'), COMBAT.wrecks.ticks + w.tick, UNITS[unit('compactor')]!.cost / 4]);
    reloads(w, 100);
    steps(w, COMBAT.wrecks.ticks);
    expect(w.writeWrecks().length).toBe(0);
  });

  it('an idle rig drives to a wreck and gets a quarter of its price in Scrap', () => {
    const w = field([FACTION_MECHANICAL, FACTION_CIVIL]);
    const rig = quiet(w, 0, 'recoveryRig', 60, 60);
    quiet(w, 1, 'hardhat', 100, 100);
    destroy(w, quiet(w, 1, 'compactor', 68, 60));
    const before = w.base!.players[0]!.cScrap;
    steps(w, 15 * 15);
    expect(w.x[rig]!).toBeGreaterThan(at(63));
    expect(w.writeWrecks().length / WRECK_STRIDE).toBe(0);
    expect(w.base!.players[0]!.cScrap - before).toBe((UNITS[unit('compactor')]!.cost / 4) * 100);
  });

  it('mends vehicles near it, not soldiers, not itself, and not those further off', () => {
    const w = field([FACTION_MECHANICAL, FACTION_CIVIL]);
    const rig = quiet(w, 0, 'recoveryRig', 60, 60);
    const list = [rig, quiet(w, 0, 'bulwark', 62, 60), quiet(w, 0, 'rivetman', 60, 62), quiet(w, 0, 'bulwark', 70, 60)];
    quiet(w, 1, 'hardhat', 100, 100);
    for (const u of list) w.hp[u] = 50;
    steps(w, 60); // before Field Maintenance sets in
    expect(list.map((u) => (w.hp[u]! > 50 ? 1 : 0))).toEqual([0, 1, 0, 0]);
    expect(w.hp[list[1]!]).toBe(50 + 4 * Math.trunc((UNITS[unit('bulwark')]!.hp * COMBAT.rig.tenthsPerSecond) / 1000));
  });
});

describe('Machine Shop research', () => {
  const player = (w: World) => w.base!.players[0]!;
  function shop(): { w: World; id: number } {
    const w = match([FACTION_MECHANICAL, FACTION_CIVIL]);
    player(w).cScrap = 1_000_000;
    add(w, 'combustionPlant', 0, ...near(w, 10, 8));
    return { w, id: add(w, 'machineShop', 0, ...near(w, 10, 0)) };
  }
  const research = (w: World, id: number, upgrade: number): void => w.applyCommand({ kind: CMD_RESEARCH, units: [], target: id, upgrade });

  it('Plated Armor costs its price and gives vehicles, there and new, a fifth more HP; soldiers none', () => {
    const { w, id } = shop();
    const old = quiet(w, 0, 'bulwark', ...near(w, 16, 4));
    const man = quiet(w, 0, 'rivetman', ...near(w, 18, 4));
    const before = player(w).cScrap;
    research(w, id, UPGRADE_ARMOR);
    for (let t = 0; t < 3000 && !player(w).upgrades; t++) w.step();
    expect(player(w).upgrades).toBe(1 << UPGRADE_ARMOR);
    expect(before - player(w).cScrap).toBe(COMBAT.upgrades[UPGRADE_ARMOR]!.cost * 100);
    const full = UNITS[unit('bulwark')]!.hp;
    expect(w.hp[old]).toBe((full * 6) / 5);
    expect(state(w, old) & STATE_PLATED).toBe(STATE_PLATED);
    expect(w.hp[quiet(w, 0, 'bulwark', ...near(w, 16, 8))]).toBe((full * 6) / 5);
    expect(w.hp[man]).toBe(UNITS[unit('rivetman')]!.hp);
    const cost = player(w).cScrap;
    research(w, id, UPGRADE_ARMOR); // done already
    steps(w, 30);
    expect(player(w).cScrap).toBe(cost);
    reloads(w, 60);
  });

  it('stopping gives the Scrap back, and only a Machine Shop can do it', () => {
    const { w, id } = shop();
    const before = player(w).cScrap;
    research(w, id - 1, UPGRADE_FIRE);
    research(w, id, UPGRADE_FIRE);
    steps(w, 60);
    expect(player(w).cScrap).toBeLessThan(before);
    reloads(w, 30);
    research(w, id, -1);
    expect(player(w).cScrap).toBe(before);
    steps(w, 30);
    expect([player(w).cScrap, player(w).upgrades]).toEqual([before, 0]);
  });

  it('Geared Transmission and Autoloader make vehicles 15% faster on the road and at the gun', () => {
    const run = (up: number): [number, number] => {
      const w = field([FACTION_MECHANICAL, FACTION_CIVIL]);
      if (up >= 0) w.base!.finishResearch(0, up);
      const mover = quiet(w, 0, 'bulwark', 40, 40);
      w.applyCommand({ kind: CMD_MOVE, units: [mover], x: at(80), y: at(40) });
      const gun = w.addUnit(0, unit('strider'), at(60), at(80));
      const foe = quiet(w, 1, 'compactor', 64, 80);
      let shots = 0;
      let last = 0;
      steps(w, 60);
      const x = w.x[mover]!;
      for (let t = 0; t < 150; t++) {
        w.step();
        w.hp[foe] = 1000;
        if (w.reload[gun]! > last) shots++;
        last = w.reload[gun]!;
      }
      return [w.x[mover]! - x, shots];
    };
    const [plain, fast, quick] = [run(-1), run(UPGRADE_SPEED), run(UPGRADE_FIRE)];
    expect(fast[0] / plain[0]).toBeGreaterThan(1.12);
    expect(fast[0] / plain[0]).toBeLessThan(1.18);
    expect(quick[1] / plain[1]).toBeGreaterThan(1.05);
  });
});

describe('the Thick Wall', () => {
  it('drawn over Concrete Walls it thickens them at once for the difference; elsewhere it goes up as usual', () => {
    const w = match([FACTION_CIVIL, FACTION_MECHANICAL]);
    const b = w.base!;
    add(w, 'generatorYard', 0, ...near(w, 10, 8));
    const [x, y] = near(w, 8, 0);
    const walls = [0, 1, 2].map((k) => add(w, 'concreteWall', 0, x + k, y));
    b.buildings[walls[1]!]!.hp = 90;
    const type = building('thickWall');
    const draw = () => w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: type, x, y, x2: x + 3, y2: y });
    draw(); // no lab yet
    expect(b.buildings[walls[0]!]!.type).toBe(building('concreteWall'));
    add(w, 'materialsTestingLab', 0, ...near(w, 14, 8));
    const before = b.players[0]!.cScrap;
    const count = b.buildings.length;
    draw();
    expect(walls.map((id) => b.buildings[id]!.type)).toEqual([type, type, type]);
    expect(walls.map((id) => b.buildings[id]!.hp)).toEqual([780, 480, 780]);
    expect(before - b.players[0]!.cScrap).toBe(3 * 24 * 100);
    expect(b.buildings.length).toBe(count + 1); // the fourth segment is new
    draw(); // nothing left to thicken
    expect(b.players[0]!.cScrap).toBe(before - 3 * 24 * 100);
    reloads(w, 60);
  });

  it("can't be drawn over another player's walls", () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL]);
    add(w, 'generatorYard', 0, ...near(w, 10, 8));
    add(w, 'materialsTestingLab', 0, ...near(w, 14, 8));
    const [x, y] = near(w, 8, 0);
    const theirs = add(w, 'concreteWall', 1, x, y);
    w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: building('thickWall'), x, y, x2: x, y2: y });
    expect(w.base!.buildings[theirs]!.type).toBe(building('concreteWall'));
  });
});
