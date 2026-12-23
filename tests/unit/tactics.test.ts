import { describe, expect, it, vi } from 'vitest';
import { BUILDINGS, COMBAT, ECONOMY, FACTION_CHEMICAL, FACTION_CIVIL, FACTION_ELECTRICAL, FACTION_MECHANICAL, MAPS, UNITS } from '../../src/sim/catalog';
import { ORDER_ATTACK_MOVE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { B_DONE } from '../../src/sim/placement';
import { FULL_CHARGE, launchStrike } from '../../src/sim/strikes';
import { attack, raid, supportWanted } from '../../src/sim/tactics';
import { World, matchConfig } from '../../src/sim/world';
import './flat-city';

/** What the computer does with the units that need a plan of their own (Phase 5, part 2). It is player 1 here, at level Expert. */

vi.setConfig({ testTimeout: 60_000 });

const EXPERT = 4;
const unit = (s: string): number => UNITS.findIndex((u) => u.id === s);
const building = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);
const steps = (w: World, n: number): void => {
  for (let t = 0; t < n; t++) w.step();
};

function match(faction: number, enemy = FACTION_MECHANICAL): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(CONFIG, MAPS[0]!), [enemy, faction], { kind: 'base', map: 0, opponent: 1, armies: [[], []], fog: 0, levels: [0, EXPERT] });
}

function add(w: World, type: string, owner: number, tx: number, ty: number): number {
  const id = w.base!.addBuilding(building(type), owner, tx, ty, B_DONE);
  w.base!.mapChanged();
  w.base!.updatePower();
  return id;
}

/** Player 1's gathering place, in tiles. */
const home = (w: World): [number, number] => [w.base!.aiGatherX[1]! >> F.FRACTION_BITS, w.base!.aiGatherY[1]! >> F.FRACTION_BITS];
const units = (w: World, type: string, p: number, n: number, tx: number, ty: number): number[] => Array.from({ length: n }, (_, k) => w.addUnit(p, unit(type), F.fromInt(tx + (k % 5) * 2), F.fromInt(ty + Math.trunc(k / 5) * 2)));

describe('supporting units', () => {
  it('are kept in small numbers, by level', () => {
    expect(supportWanted(() => 0, FACTION_ELECTRICAL, 1)).toBe(-1);
    expect(supportWanted(() => 0, FACTION_ELECTRICAL, 2)).toBe(unit('empVan'));
    expect(supportWanted(() => 1, FACTION_ELECTRICAL, 3)).toBe(-1);
    expect(supportWanted((t) => (t === unit('skyCrane') ? 1 : 0), FACTION_CIVIL, 3)).toBe(unit('tunnelBoringMachine'));
  });

  it('an EMP Van drives in among tanks and switches them off', () => {
    const w = match(FACTION_ELECTRICAL);
    const [x, y] = home(w);
    const tanks = units(w, 'bulwark', 0, 3, x - 24, y);
    for (const i of tanks) w.reload[i] = 1_000_000;
    units(w, 'empVan', 1, 1, x - 16, y);
    let most = 0;
    for (let k = 0; k < 300; k++) {
      w.step();
      most = Math.max(most, tanks.filter((i) => w.off[i]! > w.tick).length);
    }
    // Not at the first one within reach.
    expect(most).toBeGreaterThanOrEqual(2);
  });

  it('a Fume Carrier lays its gas over soldiers', () => {
    const w = match(FACTION_CHEMICAL);
    const [x, y] = home(w);
    const men = units(w, 'rivetman', 0, 5, x - 24, y);
    for (const i of men) w.reload[i] = 1_000_000;
    units(w, 'fumeCarrier', 1, 1, x - 14, y);
    steps(w, 300);
    expect(men.some((i) => w.hp[i]! < w.maxHp(i))).toBe(true);
  });

  it('a Sky Crane sets a Pillbox down at a refinery without defenses', () => {
    const w = match(FACTION_CIVIL);
    const [hx, hy] = w.base!.homeTile(1);
    add(w, 'helipad', 1, hx - 8, hy);
    const post = add(w, 'batchingPlant', 1, hx - 24, hy);
    const boxes = (): number[] => w.base!.buildings.flatMap((b, id) => (b.owner === 1 && b.type === building('pillbox') ? [id] : []));
    units(w, 'skyCrane', 1, 1, hx - 7, hy + 1);
    let near = false;
    for (let k = 0; k < 900 && !near; k++) {
      w.base!.players[1]!.cScrap = 300_000;
      w.step();
      near = boxes().some((id) => F.distance(...w.base!.middleOf(id), ...w.base!.middleOf(post)) <= 10 * F.ONE);
    }
    expect(near).toBe(true);
  });

  it('a Tunnel Boring Machine takes soldiers aboard and brings them up behind the enemy HQ', () => {
    const w = match(FACTION_CIVIL);
    const [x, y] = home(w);
    const men = units(w, 'hardhat', 1, 10, x - 4, y);
    units(w, 'tunnelBoringMachine', 1, 1, x, y + 5);
    const [ex, ey] = w.base!.homeOf(0);
    const there = (): number => men.filter((i) => w.alive[i] && w.inside[i]! < 0 && F.distance(w.x[i]!, w.y[i]!, ex, ey) < 16 * F.ONE).length;
    let most = 0;
    for (let k = 0; k < 900; k++) {
      w.step();
      most = Math.max(most, there());
    }
    expect(most).toBeGreaterThanOrEqual(4);
  });

  it('soldiers man a Pillbox, but never the whole army', () => {
    const w = match(FACTION_CIVIL);
    const [x, y] = home(w);
    const box = add(w, 'pillbox', 1, x, y + 4);
    const men = units(w, 'hardhat', 1, 14, x - 6, y);
    steps(w, 300);
    const inside = men.filter((i) => w.inside[i] === box).length;
    expect(inside).toBe(6);
  });
});

describe('getting out of danger', () => {
  it('leaves the square a Capstone is about to hit', () => {
    const w = match(FACTION_CIVIL, FACTION_MECHANICAL);
    const [x, y] = home(w);
    const tanks = units(w, 'compactor', 1, 4, x - 4, y);
    const id = add(w, 'grandTrebuchet', 0, 40, 112);
    steps(w, 20);
    w.base!.buildings[id]!.charge = FULL_CHARGE;
    expect(launchStrike(w.base!, id, w.x[tanks[1]!]!, w.y[tanks[1]!]!)).toBe(true);
    steps(w, COMBAT.strikes.delayTicks + 2);
    expect(tanks.filter((i) => w.alive[i]).length).toBe(4);
  });

  it('soldiers without masks leave gas', () => {
    const w = match(FACTION_CIVIL, FACTION_CHEMICAL);
    const [x, y] = home(w);
    const [man] = units(w, 'hardhat', 1, 1, x - 6, y);
    w.layGas(0, w.x[man!]!, w.y[man!]!, 2048, 600);
    expect(w.inFoeGas(man!)).toBe(true);
    steps(w, 90);
    expect(w.alive[man!]).toBe(1);
    expect(w.inFoeGas(man!)).toBe(false);
  });
});

describe('attacks', () => {
  it('a big wave comes from two sides, a small one straight', () => {
    const w = match(FACTION_MECHANICAL);
    const [x, y] = home(w);
    const army = units(w, 'bulwark', 1, 10, x - 6, y).concat(units(w, 'strider', 1, 5, x - 6, y + 6));
    const goal = w.base!.homeOf(0);
    const seen: number[][] = [];
    const along = w.attackAlong.bind(w);
    w.attackAlong = (team: number[], spots: number[]): void => {
      seen.push(team, spots);
      along(team, spots);
    };
    attack(w.base!, 1, army.slice(0, 8), goal, true, 0);
    expect(seen).toEqual([]);
    attack(w.base!, 1, army, goal, true, 0);
    // The quick ones go round.
    expect([...seen[0]!].sort((a, b) => a - b)).toEqual(army.slice(10));
    expect(F.distance(seen[1]![0]!, seen[1]![1]!, ...goal)).toBeGreaterThan(20 * F.ONE);
    expect(seen[1]!.slice(2)).toEqual(goal);
    expect(army.every((i) => w.order[i] === ORDER_ATTACK_MOVE)).toBe(true);
  });

  it('raiders go for the enemy refinery farthest from the enemy HQ', () => {
    const w = match(FACTION_MECHANICAL, FACTION_CIVIL);
    const [ex, ey] = w.base!.homeTile(0);
    add(w, 'batchingPlant', 0, ex + 8, ey);
    const far = add(w, 'batchingPlant', 0, ex + 28, ey - 10);
    const [x, y] = home(w);
    const quick = units(w, 'strider', 1, 6, x - 6, y);
    units(w, 'exoTrooper', 1, 6, x - 6, y + 6);
    const goals: number[][] = [];
    const go = w.attackMove.bind(w);
    w.attackMove = (team: number[], gx: number, gy: number): void => {
      goals.push([gx, gy]);
      go(team, gx, gy);
    };
    expect(raid(w.base!, 1, quick, 5).length).toBe(5);
    expect(F.distance(goals[0]![0]!, goals[0]![1]!, ...w.base!.middleOf(far))).toBeLessThanOrEqual(16 * F.ONE);
    // Too few for a party: nobody goes.
    expect(raid(w.base!, 1, quick.slice(0, 3), 5)).toEqual([]);
  });
});
