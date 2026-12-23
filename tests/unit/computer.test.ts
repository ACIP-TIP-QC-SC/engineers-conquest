import { describe, expect, it, vi } from 'vitest';
import { BUILDINGS, FACTIONS, MAPS, MAP_CANYON, UNITS, WEAPONS, sidesOn, unitCapOf } from '../../src/sim/catalog';
import { LEVELS, think } from '../../src/sim/computer';
import { ORDER_ATTACK_MOVE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { B_DONE, B_GONE, B_RISING } from '../../src/sim/placement';
import { World, matchConfig } from '../../src/sim/world';

/** The computer players of the four levels (Phase 5). Level 0 is a person, who does nothing here. */

// Whole matches, on computers that may be busy.
vi.setConfig({ testTimeout: 60_000 });

const EASY = 1;
const MODERATE = 2;
const HARD = 3;
const EXPERT = 4;
const MINUTE = 900;

function match(levels: number[], factions: number[] = levels.map((_, p) => p), mapIndex = 0): World {
  const map = MAPS[mapIndex]!;
  const sides = levels.length > 2 ? { sides: sidesOn(map, false)! } : {};
  const setup = { kind: 'base' as const, map: mapIndex, opponent: 1, armies: [[], []] as [[], []], fog: 1, levels, ...sides };
  return new World(5, unitCapOf(map), 'match', matchConfig(CONFIG, map), factions, setup);
}

/** Runs until update `tick`, or until somebody has won. */
function runTo(w: World, tick: number): World {
  while (w.tick < tick && w.base!.winner < 0) w.step();
  return w;
}

const unit = (id: string): number => UNITS.findIndex((u) => u.id === id);
const standing = (w: World, p: number, role: string): number => w.base!.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === role).length;
const unitsOf = (w: World, p: number): number[] => Array.from({ length: w.unitCount }, (_, i) => i).filter((i) => w.alive[i] && w.team[i] === p);
const fighters = (w: World, p: number): number[] => unitsOf(w, p).filter((i) => UNITS[w.utype[i]!]!.weapon >= 0);

describe('the four levels', () => {
  it('are Easy, Moderate, Hard and Expert', () => {
    expect(LEVELS.map((l) => l.name)).toEqual(['Easy', 'Moderate', 'Hard', 'Expert']);
  });

  it('start with what a person starts with: an HQ and the same Scrap', () => {
    const w = match([0, EXPERT], [0, 0]);
    expect(w.base!.buildings.filter((b) => b.owner === 1).map((b) => b.type)).toEqual([FACTIONS[0]!.hq]);
    expect(w.base!.players[1]!.cScrap).toBe(w.base!.players[0]!.cScrap);
    expect(unitsOf(w, 1)).toEqual([]);
  });

  for (let level = EASY; level <= EXPERT; level++) {
    it(`${LEVELS[level - 1]!.name} has an economy and an army after 5 minutes with every faction`, () => {
      const w = runTo(match([level, level, level, level], [0, 1, 2, 3], MAP_CANYON), 5 * MINUTE);
      for (let p = 0; p < 4; p++) {
        const built = `${LEVELS[level - 1]!.name}, ${FACTIONS[p]!.name}`;
        expect(standing(w, p, 'refinery'), built).toBeGreaterThanOrEqual(level >= HARD ? 2 : 1);
        expect(standing(w, p, 'barracks'), built).toBeGreaterThanOrEqual(1);
        expect(standing(w, p, 'factory'), built).toBeGreaterThanOrEqual(1);
        expect(fighters(w, p).length, built).toBeGreaterThanOrEqual(5);
      }
    });
  }

  it('Easy beats somebody who does nothing', () => {
    const w = runTo(match([0, EASY]), 20 * MINUTE);
    expect(w.base!.winner).toBe(1);
    // It gives a beginner time: nobody is at the door before minute 7.
    expect(w.tick).toBeGreaterThan(7 * MINUTE);
  });

  it('Hard beats Easy from the first start', () => {
    expect(runTo(match([HARD, EASY], [1, 1]), 25 * MINUTE).base!.winner).toBe(0);
  });

  it('Hard beats Easy from the other start', () => {
    expect(runTo(match([EASY, HARD], [2, 2]), 25 * MINUTE).base!.winner).toBe(1);
  });
});

describe('fair play', () => {
  it('a decision costs what it costs a person: orders alone never add Scrap, units or health', () => {
    const w = runTo(match([0, EXPERT]), 3 * MINUTE);
    const before = [w.base!.players[1]!.cScrap, unitsOf(w, 1).length, ...w.base!.buildings.map((b) => b.hp)];
    think(w.base!, 1, LEVELS[EXPERT - 1]!);
    const { buildings, players } = w.base!;
    expect(players[1]!.cScrap).toBeLessThanOrEqual(before[0]!);
    expect(unitsOf(w, 1).length).toBe(before[1]);
    buildings.slice(0, before.length - 2).forEach((b, id) => expect(b.hp).toBe(before[id + 2]));
  });

  it('knows only of units its side sees', () => {
    const w = match([0, EXPERT]);
    const [x, y] = MAPS[0]!.hq[0];
    for (let k = 0; k < 10; k++) w.addUnit(0, unit('compactor'), F.fromInt(x + 6 + k), F.fromInt(y + 8));
    runTo(w, 60);
    expect([...w.base!.ai]).toEqual([...w.base!.ai].map(() => 0));
  });
});

describe('what it does', () => {
  it('builds again what was destroyed', () => {
    const w = runTo(match([0, MODERATE]), 5 * MINUTE);
    const base = w.base!;
    const lost = base.buildings.findIndex((b) => b.owner === 1 && b.state === B_DONE && BUILDINGS[b.type]!.role === 'barracks');
    base.buildings[lost]!.hp = 1;
    base.hurtBuilding(lost, WEAPONS[UNITS[unit('coilgunner')]!.weapon]!, 100, 0);
    expect(base.buildings[lost]!.state).toBe(B_GONE);
    for (let k = 0; k < 2 * MINUTE; k++) w.step();
    expect(base.buildings.some((b) => b.owner === 1 && (b.state === B_DONE || b.state === B_RISING) && BUILDINGS[b.type]!.role === 'barracks')).toBe(true);
  });

  it('goes after whoever attacks its base', () => {
    const w = runTo(match([0, HARD]), 4 * MINUTE);
    const [x, y] = MAPS[0]!.hq[1];
    const i = w.addUnit(0, unit('compactor'), F.fromInt(x + 2), F.fromInt(y + 9));
    runTo(w, w.tick + 2 * 15);
    // The army leaves its place for it.
    expect(fighters(w, 1).filter((k) => w.order[k] === ORDER_ATTACK_MOVE).length).toBeGreaterThanOrEqual(5);
    runTo(w, w.tick + 5 * 15);
    expect(w.hp[i]).toBeLessThan(w.maxHp(i) * 0.75);
  });

  it('Expert sends badly damaged vehicles home for repair', () => {
    const w = runTo(match([0, EXPERT]), 8 * MINUTE);
    expect(standing(w, 1, 'repair')).toBeGreaterThanOrEqual(1);
    const [x, y] = MAPS[0]!.hq[0];
    const i = w.addUnit(1, unit('bulwark'), F.fromInt((x + MAPS[0]!.hq[1][0]) >> 1), F.fromInt((y + MAPS[0]!.hq[1][1]) >> 1));
    w.hp[i] = w.maxHp(i) >> 3;
    think(w.base!, 1, LEVELS[EXPERT - 1]!);
    const bay = w.base!.buildings.findIndex((b) => b.owner === 1 && b.state === B_DONE && BUILDINGS[b.type]!.role === 'repair');
    const [bx, by] = w.base!.middleOf(bay);
    const off = (): number => F.distance(w.x[i]!, w.y[i]!, bx, by);
    const far = off();
    for (let k = 0; k < 20 * 15; k++) w.step();
    expect(w.alive[i]).toBe(1);
    expect(off()).toBeLessThan(far - 10 * F.ONE);
  });

  it('a saved match carries on exactly as the one it was saved from', () => {
    const w = runTo(match([MODERATE, EXPERT]), 6 * MINUTE);
    const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
    for (let k = 0; k < 2 * MINUTE; k++) {
      w.step();
      again.step();
    }
    expect(again.checksum()).toBe(w.checksum());
  });
});
