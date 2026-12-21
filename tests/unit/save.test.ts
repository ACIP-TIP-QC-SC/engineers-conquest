import { describe, expect, it } from 'vitest';
import { World, matchConfig, type WorldSave } from '../../src/sim/world';
import { BUILDINGS, ECONOMY, FACTION_CIVIL, FACTION_MECHANICAL, MAP1, UNITS } from '../../src/sim/catalog';
import { CMD_BUILD, CMD_BUILD_WALL, CMD_FORCE_FIRE, CMD_MOVE, CMD_QUEUE, CMD_RALLY, type Command } from '../../src/sim/commands';
import { B_DONE } from '../../src/sim/placement';
import * as F from '../../src/sim/fixed';

const id = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);
const unit = (s: string): number => UNITS.findIndex((u) => u.id === s);

/** A scripted match: commands at set updates, using whatever the base holds by then. */
function script(w: World, until: number, from = w.tick): void {
  const [hx, hy] = MAP1.hq[0];
  const mech = w.base!.players[0]!.faction === FACTION_MECHANICAL;
  const at = (s: string) => w.base!.buildings.findIndex((b) => b.owner === 0 && b.type === id(s) && b.state === B_DONE);
  const names = mech
    ? { power: 'combustionPlant', camp: 'fittersBarracks', ref: 'salvageMill', depot: 'fabricationBay', wall: 'steelPlateWall', builder: 'fitter', infantry: 'rivetman' }
    : { power: 'generatorYard', camp: 'workerCamp', ref: 'batchingPlant', depot: 'heavyEquipmentDepot', wall: 'concreteWall', builder: 'surveyor', infantry: 'hardhat' };
  const plan: Record<number, () => Command | null> = {
    1: () => ({ kind: CMD_BUILD, units: [], building: id(names.power), x: hx + 6, y: hy }),
    200: () => ({ kind: CMD_BUILD, units: [], building: id(names.camp), x: hx + 6, y: hy + 3 }),
    320: () => ({ kind: CMD_BUILD, units: [], building: id(names.ref), x: hx - 1, y: hy - 4 }),
    700: () => (at(names.camp) >= 0 ? { kind: CMD_QUEUE, units: [], target: at(names.camp), unit: unit(names.infantry) } : null),
    705: () => (at(names.camp) >= 0 ? { kind: CMD_RALLY, units: [], target: at(names.camp), x: F.fromInt(hx + 12), y: F.fromInt(hy - 6) } : null),
    800: () => ({ kind: CMD_BUILD_WALL, units: [], building: id(names.wall), x: hx - 2, y: hy + 6, x2: hx + 6, y2: hy + 6 }),
    1300: () => ({ kind: CMD_BUILD, units: [], building: id(names.depot), x: hx + 10, y: hy + 1 }),
  };
  for (let t = from; t < until; t++) {
    const make = plan[t];
    const c = make?.();
    if (c) w.applyCommand(c);
    w.step();
  }
}

/** Two worlds hold exactly the same rules state: every array, counter and cached route. */
function same(a: World, b: World): void {
  expect(b.checksum()).toBe(a.checksum());
  expect(b.saveState()).toEqual(a.saveState());
}

/** Through JSON, as the app stores it. */
const roundTrip = (s: WorldSave): WorldSave => JSON.parse(JSON.stringify(s)) as WorldSave;

describe('saving a match', () => {
  for (const faction of [FACTION_CIVIL, FACTION_MECHANICAL]) {
    it(`a reloaded ${faction === FACTION_CIVIL ? 'Civil' : 'Mechanical'} match carries on exactly as the original, update after update`, () => {
      const a = new World(42, ECONOMY.unitCap, 'match', matchConfig(), [faction, 1 - faction]);
      script(a, 900);
      const save = roundTrip(a.saveState());
      const b = World.fromSave(save);
      expect(b.checksum()).toBe(save.checksum);
      expect(b.tick).toBe(900);
      // Both carry on with the same orders; they must stay the same at every update.
      for (let t = 900; t < 2400; t += 50) {
        script(a, t + 50, t);
        script(b, t + 50, t);
        same(a, b);
      }
      expect(b.base!.buildings.filter((x) => x.owner === 0 && x.state === B_DONE).length).toBeGreaterThanOrEqual(3);
    });
  }

  it('keeps moving groups, shells, damage and routes in flight', () => {
    const a = new World(7, ECONOMY.unitCap, 'match', matchConfig(), [0, 1]);
    script(a, 400);
    const tanks: number[] = [];
    for (let k = 0; k < 12; k++) tanks.push(a.addUnit(0, 0, F.fromInt(20 + (k % 4)), F.fromInt(96 + (k >> 2))));
    a.applyCommand({ kind: CMD_MOVE, units: tanks.slice(0, 8), x: F.fromInt(64), y: F.fromInt(40) });
    const plant = a.base!.buildings.findIndex((b) => b.owner === 0 && b.type === id('generatorYard'));
    const p = a.base!.buildings[plant]!;
    a.applyCommand({ kind: CMD_FORCE_FIRE, units: tanks.slice(8), x: F.fromInt(p.tx + 1), y: F.fromInt(p.ty + 1) });
    for (let t = 0; t < 40; t++) a.step();
    const save = roundTrip(a.saveState());
    const b = World.fromSave(save);
    for (let t = 0; t < 600; t++) {
      a.step();
      b.step();
    }
    same(a, b);
    expect(b.base!.buildings[plant]!.hp).toBe(a.base!.buildings[plant]!.hp);
    expect(a.base!.buildings[plant]!.hp).toBeLessThan(BUILDINGS[id('generatorYard')]!.hp);
  });

  it('a 200-tank battle reloads exactly too, routes and computer squads included', () => {
    for (const mode of ['play', 'stress'] as const) {
      const a = new World(9, 200, mode);
      for (let t = 0; t < 450; t++) a.step();
      const b = World.fromSave(roundTrip(a.saveState()));
      for (let t = 0; t < 450; t++) {
        a.step();
        b.step();
      }
      same(a, b);
    }
  });

  it('stays small enough to keep on the iPad', () => {
    const a = new World(1, ECONOMY.unitCap, 'match', matchConfig(), [0, 1]);
    script(a, 1500);
    expect(JSON.stringify(a.saveState()).length).toBeLessThan(1_000_000);
  });

  it('refuses a save in another format', () => {
    const a = new World(1, ECONOMY.unitCap, 'match', matchConfig(), [0, 1]);
    const save = { ...a.saveState(), format: 999 };
    expect(() => World.fromSave(save)).toThrow(/format/);
  });
});
