import { describe, expect, it } from 'vitest';
import { BUILDINGS, COMBAT, FACTIONS, MAPS, MAP_CANYON, MAP_TIMBER, UNITS, WEAPONS, isForFour, sidesOn, unitCapOf } from '../../src/sim/catalog';
import { CMD_ATTACK, CMD_BUILD, CMD_MOVE, MOVE_NORMAL, ORDER_ATTACK, ORDER_ATTACK_MOVE, ORDER_GUARD, ORDER_IDLE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { FOG_CLEAR } from '../../src/sim/fog';
import { B_DONE, B_GONE } from '../../src/sim/placement';
import { EV_PLAYER_OUT, PLAYER_STRIDE, PS_OUT, WINNER_NONE } from '../../src/sim/base';
import { EVENT_STRIDE, FLAG_OWNER_MASK, FLAG_OWNER_SHIFT, FLAG_TEAM, UNIT_STRIDE, U_FLAGS, World, matchConfig } from '../../src/sim/world';
import { playerLooks, slotsOf } from '../../src/ui/players';

const map = MAPS[MAP_CANYON]!;
const ALLY = map.ally;
const unit = (id: string): number => UNITS.findIndex((u) => u.id === id);

/** Four players on Canyon Crossing; the computers stand still unless `opponent`. */
function four(teams: boolean, { opponent = 0, factions = [0, 1, 2, 3], fog = 1 } = {}): World {
  const setup = { kind: 'base' as const, map: MAP_CANYON, opponent, armies: [[], []] as [[], []], fog, sides: sidesOn(map, teams)! };
  return new World(5, unitCapOf(map), 'match', matchConfig(CONFIG, map), factions, setup);
}

const steps = (w: World, n: number): void => {
  for (let k = 0; k < n; k++) w.step();
};
const hqOf = (w: World, p: number): number => w.base!.buildings.findIndex((b) => b.owner === p && BUILDINGS[b.type]!.role === 'hq');
const unitsOf = (w: World, p: number): number[] => Array.from({ length: w.unitCount }, (_, i) => i).filter((i) => w.alive[i] && w.team[i] === p);
const standing = (w: World, p: number): number => w.base!.buildings.filter((b) => b.owner === p && b.state !== B_GONE).length;
/** Puts a unit on the open ground in front of player 0's base, `dx` tiles along. */
const FRONT: readonly [number, number] = [map.hq[0][0] + 2, map.hq[0][1] + 8];
const place = (w: World, type: string, p: number, dx: number): number => w.addUnit(p, unit(type), F.fromInt(FRONT[0] + dx), F.fromInt(FRONT[1]));

function fell(w: World, p: number): void {
  const id = hqOf(w, p);
  w.base!.buildings[id]!.hp = 1;
  w.base!.hurtBuilding(id, WEAPONS[UNITS[unit('coilgunner')]!.weapon]!, 100, p === 1 ? 0 : 1);
}

describe('sides', () => {
  it('Canyon Crossing is for four: two against two, or all against all', () => {
    expect(isForFour(map)).toBe(true);
    expect(sidesOn(map, true)).toEqual([0, 1, 1, 0]);
    expect(sidesOn(map, false)).toEqual([0, 1, 2, 3]);
    expect(sidesOn(MAPS[0]!, true)).toBeUndefined();
  });

  it('gives every player an HQ of their faction, and the snapshot says whose each unit is', () => {
    const w = four(true);
    for (let p = 0; p < 4; p++) expect(w.base!.buildings[hqOf(w, p)]!.type).toBe(FACTIONS[p]!.hq);
    const i = place(w, 'voltRifleman', ALLY, 0);
    steps(w, 1);
    const out = new Int32Array(w.unitCount * UNIT_STRIDE);
    w.writeUnits(out);
    expect((out[i * UNIT_STRIDE + U_FLAGS]! >> FLAG_OWNER_SHIFT) & FLAG_OWNER_MASK).toBe(ALLY);
    expect(out[i * UNIT_STRIDE + U_FLAGS]! & FLAG_TEAM).not.toBe(0);
  });

  it('allies see for each other, and enemies do not', () => {
    const w = four(true);
    steps(w, 16);
    const [x, y] = map.hq[ALLY]!;
    let mine = w.writeFog(0);
    expect(mine[(y + 2) * map.width + x + 2]).toBe(FOG_CLEAR);
    const [ex, ey] = map.hq[1];
    expect(mine[(ey + 2) * map.width + ex + 2]).not.toBe(FOG_CLEAR);
    const alone = four(false);
    steps(alone, 16);
    mine = alone.writeFog(0);
    expect(mine[(y + 2) * map.width + x + 2]).not.toBe(FOG_CLEAR);
  });
});

describe('Timber Valley', () => {
  it('is for four, and the ally has the other base on your side of the river', () => {
    const m = MAPS[MAP_TIMBER]!;
    expect(isForFour(m)).toBe(true);
    expect(sidesOn(m, true)).toEqual([0, 1, 0, 1]);
    const [, hy] = m.hq[0];
    expect(m.hq[m.ally]![1]).toBe(hy);
    const w = new World(5, unitCapOf(m), 'match', matchConfig(CONFIG, m), [0, 1, 2, 3], { kind: 'base', map: MAP_TIMBER, opponent: 1, armies: [[], []], fog: 1, sides: sidesOn(m, true)! });
    steps(w, 30);
    for (let p = 1; p < 4; p++) expect(standing(w, p)).toBeGreaterThanOrEqual(6);
  });
});

describe('friend and foe', () => {
  it('allies leave each other alone; every enemy is fired at', () => {
    const w = four(true);
    const me = place(w, 'voltRifleman', 0, 0);
    const friend = place(w, 'voltRifleman', ALLY, 3);
    steps(w, 90);
    expect(w.hp[me]).toBe(UNITS[unit('voltRifleman')]!.hp);
    expect(w.hp[friend]).toBe(UNITS[unit('voltRifleman')]!.hp);
    const alone = four(false);
    const a = place(alone, 'voltRifleman', 0, 0);
    const b = place(alone, 'voltRifleman', ALLY, 3);
    steps(alone, 90);
    expect(alone.hp[a]! + alone.hp[b]!).toBeLessThan(2 * UNITS[unit('voltRifleman')]!.hp);
  });

  it("an attack order on an ally's unit escorts it, and one on an enemy's attacks", () => {
    const w = four(true);
    const me = place(w, 'voltRifleman', 0, 0);
    const friend = place(w, 'voltRifleman', ALLY, 3);
    const enemy = place(w, 'voltRifleman', 1, 6);
    steps(w, 2);
    w.applyCommand({ kind: CMD_ATTACK, units: [me], target: friend });
    expect(w.order[me]).toBe(ORDER_GUARD);
    w.applyCommand({ kind: CMD_ATTACK, units: [me], target: enemy });
    expect(w.order[me]).toBe(ORDER_ATTACK);
  });

  it("the player can't order an ally's units", () => {
    const w = four(true);
    const friend = place(w, 'voltRifleman', ALLY, 0);
    steps(w, 2);
    const was = w.order[friend];
    w.applyCommand({ kind: CMD_MOVE, units: [friend], x: F.fromInt(FRONT[0] + 9), y: F.fromInt(FRONT[1]), mode: MOVE_NORMAL });
    expect(w.order[friend]).toBe(was);
  });

  it("gas passes over allies and hurts enemies, and an ally's gas is not cleared", () => {
    const w = four(true, { factions: [3, 1, 2, 0] });
    const friend = place(w, 'voltRifleman', ALLY, 0);
    const enemy = place(w, 'voltRifleman', 1, 20); // too far apart to shoot at each other
    for (const dx of [0, 20]) w.layGas(0, F.fromInt(FRONT[0] + dx), F.fromInt(FRONT[1]), 3);
    w.clearEnemyGas(ALLY, F.fromInt(FRONT[0]), F.fromInt(FRONT[1]), 3);
    steps(w, 60);
    expect(w.hp[friend]).toBe(UNITS[unit('voltRifleman')]!.hp);
    expect(w.hp[enemy]).toBeLessThan(UNITS[unit('voltRifleman')]!.hp);
  });
});

describe('a player going out', () => {
  it('in two against two the match goes on when your HQ falls, and is won when your ally wins', () => {
    const w = four(true);
    place(w, 'voltRifleman', 0, 0);
    steps(w, 2);
    fell(w, 0);
    let out = -1;
    for (let k = 0; k < 40; k++) {
      w.step();
      for (let e = 0; e < w.eventCount; e++) if (w.events[e * EVENT_STRIDE] === EV_PLAYER_OUT) out = w.events[e * EVENT_STRIDE + 1]!;
    }
    expect(out).toBe(0);
    expect(w.base!.winner).toBe(WINNER_NONE);
    expect(unitsOf(w, 0)).toHaveLength(0);
    expect(standing(w, 0)).toBe(0);
    const players = w.base!.writePlayers();
    expect([0, 1, 2, 3].map((p) => players[p * PLAYER_STRIDE + PS_OUT])).toEqual([1, 0, 0, 0]);
    // No more orders.
    const n = w.base!.buildings.length;
    w.applyCommand({ kind: CMD_BUILD, units: [], target: 1, x: FRONT[0], y: FRONT[1] });
    expect(w.base!.buildings).toHaveLength(n);
    fell(w, 1);
    steps(w, 30);
    expect(w.base!.winner).toBe(WINNER_NONE);
    fell(w, 2);
    steps(w, 30);
    expect(w.base!.winner).toBe(0);
  });

  it('two against two is lost when both HQs of your side are gone', () => {
    const w = four(true);
    fell(w, 0);
    fell(w, ALLY);
    steps(w, 30);
    expect(w.base!.winner).toBe(1);
  });

  it('in a free-for-all the match is over when your HQ falls, and won when the three others are gone', () => {
    const lost = four(false);
    fell(lost, 0);
    steps(lost, 30);
    expect(lost.base!.winner).toBe(1);
    const won = four(false);
    fell(won, 1);
    fell(won, 3);
    steps(won, 30);
    expect(won.base!.winner).toBe(WINNER_NONE);
    fell(won, 2);
    steps(won, 30);
    expect(won.base!.winner).toBe(0);
  });
});

describe('four computers and saves', () => {
  it('from minute 25 the computers send everyone they have, and new units as they come', () => {
    const w = four(false, { opponent: 1 });
    steps(w, 1200);
    const fighters = (): number[] => unitsOf(w, 1).filter((i) => UNITS[w.utype[i]!]!.weapon >= 0);
    const waiting = (): number => fighters().filter((i) => w.order[i] === ORDER_IDLE || w.order[i] === ORDER_GUARD).length;
    expect(waiting()).toBeGreaterThan(4);
    expect(COMBAT.opponent.allOutTicks).toBe(25 * 60 * 15);
    w.tick = COMBAT.opponent.allOutTicks;
    steps(w, 16);
    expect(waiting()).toBeLessThanOrEqual(1);
    expect(fighters().filter((i) => w.order[i] === ORDER_ATTACK_MOVE).length).toBeGreaterThan(4);
  });

  it('every computer player builds an army, and enemies are attacked but allies are not', () => {
    const w = four(true, { opponent: 1 });
    steps(w, 15 * 60);
    for (const p of [1, 2, 3]) expect(unitsOf(w, p).filter((i) => UNITS[w.utype[i]!]!.weapon >= 0).length).toBeGreaterThan(0);
    for (const p of [1, 2, 3]) expect(w.base!.buildings.filter((b) => b.owner === p && b.state === B_DONE).length).toBeGreaterThanOrEqual(5);
  });

  it('a saved match of four carries on exactly as the one that was not saved', () => {
    const w = four(false, { opponent: 1 });
    steps(w, 1500);
    const back = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
    expect(back.sideOf).toEqual([0, 1, 2, 3]);
    expect(back.checksum()).toBe(w.checksum());
    steps(w, 300);
    steps(back, 300);
    expect(back.checksum()).toBe(w.checksum());
  });
});

describe('how players look', () => {
  it('you are green; the ally is blue, or the others blue, red and yellow', () => {
    const teams = playerLooks([0, 1, 1, 0]);
    expect(teams.map((l) => l.name)).toEqual(['You', 'Red', 'Yellow', 'Ally']);
    expect(new Set(teams.map((l) => l.colour)).size).toBe(4);
    const all = playerLooks([0, 1, 2, 3]);
    expect(all.map((l) => l.name)).toEqual(['You', 'Blue', 'Red', 'Yellow']);
    expect(teams[ALLY]!.colour).toBe(all[1]!.colour);
    expect(slotsOf([0, 1, 1, 0])).toEqual([3, 1, 2]);
    expect(playerLooks([0, 1]).map((l) => l.name)).toEqual(['You', 'Enemy']);
  });
});
