import { describe, expect, it } from 'vitest';
import { World, matchConfig, type MatchSetup } from '../../src/sim/world';
import { CONFIG } from '../../src/sim/config';
import { BUILDINGS, ECONOMY, FACTION_CIVIL, FACTION_MECHANICAL, MAP_OPEN, OPEN_GROUND, UNITS } from '../../src/sim/catalog';
import { CMD_ATTACK, CMD_MOVE, MOVE_ATTACK, ORDER_IDLE } from '../../src/sim/commands';
import { B_DONE } from '../../src/sim/placement';
import * as F from '../../src/sim/fixed';
import { ROUGH } from '../../src/sim/terrain';

/** Finding a way: narrow gaps, routes blocked under way, crowds, and back rows joining a fight. */

const unit = (s: string): number => UNITS.findIndex((u) => u.id === s);
const building = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);

interface Raw {
  addBuilding(type: number, owner: number, tx: number, ty: number, state: number): number;
  mapChanged(): void;
  removeBuilding(id: number): void;
}

/** Open ground with no bases and nobody on it, and no victory check getting in the way. */
function field(): World {
  const setup: MatchSetup = { kind: 'lab', map: MAP_OPEN, opponent: 0, armies: [[], []] };
  return new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [FACTION_CIVIL, FACTION_MECHANICAL], setup);
}

/** Puts up a wall on every tile from (x, y) to (x2, y2), except where `gap` says. */
function wall(w: World, x: number, y: number, x2: number, y2: number, gap: (x: number, y: number) => boolean = () => false): number[] {
  const b = w.base! as unknown as Raw;
  const ids: number[] = [];
  for (let ty = y; ty <= y2; ty++) {
    for (let tx = x; tx <= x2; tx++) if (!gap(tx, ty)) ids.push(b.addBuilding(building('concreteWall'), 0, tx, ty, B_DONE));
  }
  b.mapChanged();
  return ids;
}

const at = (t: number): number => F.fromInt(t) + F.HALF;
const from = (w: World, i: number, x: number, y: number): number => Math.trunc(F.distance(w.x[i]!, w.y[i]!, at(x), at(y)) / F.ONE);
const steps = (w: World, n: number): void => {
  for (let t = 0; t < n; t++) w.step();
};

describe('finding a way', () => {
  it('a Compactor takes the two-tile gap, not the nearer one-tile gap; a Hardhat takes the near one', () => {
    for (const [kind, x] of [
      ['compactor', 80],
      ['hardhat', 64],
    ] as const) {
      const w = field();
      wall(w, 30, 60, 110, 60, (tx) => tx === 64 || tx === 80 || tx === 81);
      const u = w.addUnit(0, unit(kind), at(64), at(52));
      w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(64), y: at(68) });
      let crossed = -1;
      for (let t = 0; t < 900 && w.order[u] !== ORDER_IDLE; t++) {
        w.step();
        if (crossed < 0 && w.y[u]! > F.fromInt(60)) crossed = w.x[u]! >> F.FRACTION_BITS;
      }
      expect(Math.abs(crossed - x)).toBeLessThanOrEqual(1);
      expect(from(w, u, 64, 68)).toBeLessThanOrEqual(1);
    }
  });

  it('a group whose way is closed while it is moving takes the next way round', () => {
    const w = field();
    wall(w, 30, 60, 110, 60, (tx) => (tx >= 63 && tx <= 66) || (tx >= 84 && tx <= 87));
    const us: number[] = [];
    for (let k = 0; k < 12; k++) us.push(w.addUnit(0, unit(k % 3 === 0 ? 'compactor' : 'hardhat'), at(60 + (k % 4) * 2), at(42 + (k >> 2) * 2)));
    w.applyCommand({ kind: CMD_MOVE, units: us, x: at(64), y: at(74) });
    steps(w, 75);
    // The near gap is walled up just before they get there.
    wall(w, 63, 60, 66, 60);
    steps(w, 1500);
    for (const u of us) {
      expect(w.y[u]!).toBeGreaterThan(F.fromInt(61));
      expect(from(w, u, 64, 74)).toBeLessThanOrEqual(8);
      expect(w.order[u]).toBe(ORDER_IDLE);
    }
  });

  it('a destination that is built over, or walled in, is replaced by the nearest spot that can be reached', () => {
    const w = field();
    const u = w.addUnit(0, unit('compactor'), at(40), at(64));
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(70), y: at(64) });
    steps(w, 30);
    wall(w, 66, 60, 74, 68);
    steps(w, 700);
    expect(w.order[u]).toBe(ORDER_IDLE);
    // The block's edge is 4 tiles from its middle on every side.
    expect(from(w, u, 70, 64)).toBeLessThanOrEqual(7);
  });

  it('a unit inside a closed ring moves inside it, and leaves once a side is opened', () => {
    const w = field();
    const ids = wall(w, 50, 50, 62, 62, (x, y) => x > 50 && x < 62 && y > 50 && y < 62);
    const u = w.addUnit(0, unit('hardhat'), at(56), at(56));
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(90), y: at(56) });
    steps(w, 300);
    expect(from(w, u, 61, 56)).toBeLessThanOrEqual(1);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(52), y: at(60) });
    steps(w, 100);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(90), y: at(56) });
    steps(w, 10);
    (w.base! as unknown as Raw).removeBuilding(ids[0]!);
    (w.base! as unknown as Raw).removeBuilding(ids[1]!);
    steps(w, 900);
    expect(from(w, u, 90, 56)).toBeLessThanOrEqual(1);
  });

  it('units parked in a gap do not stop others: they go round through the next gap or squeeze by', () => {
    const w = field();
    wall(w, 30, 60, 110, 60, (tx) => tx === 64 || tx === 65 || tx === 72 || tx === 73);
    for (let k = 0; k < 6; k++) w.addUnit(0, unit('compactor'), F.fromInt(65), at(57 + k * 2));
    steps(w, 60);
    const us = [0, 1, 2].map((k) => w.addUnit(0, unit('compactor'), at(62 + k * 2), at(46)));
    w.applyCommand({ kind: CMD_MOVE, units: us, x: at(64), y: at(76) });
    steps(w, 1500);
    for (const u of us) expect(from(w, u, 64, 76)).toBeLessThanOrEqual(5);
  });

  it('a unit told to attack goes round a wall to reach its target', () => {
    const w = field();
    wall(w, 50, 60, 90, 60);
    const enemy = w.addUnit(1, unit('bulwark'), at(70), at(75));
    w.hp[enemy] = 100000;
    const u = w.addUnit(0, unit('hardhat'), at(70), at(50));
    w.applyCommand({ kind: CMD_ATTACK, units: [u], target: enemy });
    steps(w, 900);
    expect(w.y[u]!).toBeGreaterThan(F.fromInt(61));
    expect(w.hp[enemy]!).toBeLessThan(100000);
  });
});

describe('back rows join the fight', () => {
  /** Share of a block of 60 soldiers that is in range of the enemy line and firing, in percent. */
  function firing(order: 'attackMove' | 'idle'): number {
    const w = field();
    const mine: number[] = [];
    for (let k = 0; k < 60; k++) mine.push(w.addUnit(0, unit('hardhat'), F.fromInt(60) + (k % 6) * 700, F.fromInt(60) + Math.trunc(k / 6) * 700));
    // A few enemies that don't die, in front of the short side.
    for (let k = 0; k < 6; k++) {
      const e = w.addUnit(1, unit('bulwark'), F.fromInt(58 + k * 2), F.fromInt(order === 'idle' ? 56 : 46));
      w.hp[e] = 1_000_000;
    }
    for (const u of mine) w.hp[u] = 1_000_000;
    if (order === 'attackMove') w.applyCommand({ kind: CMD_MOVE, units: mine, x: at(62), y: at(46), mode: MOVE_ATTACK });
    steps(w, 400);
    let n = 0;
    for (const u of mine) {
      const t = w.target[u]!;
      if (t >= 0 && F.distance(w.x[u]!, w.y[u]!, w.x[t]!, w.y[t]!) <= w.rangeOf(u)) n++;
    }
    return Math.trunc((n * 100) / mine.length);
  }

  it('on an attack move, nearly everyone reaches a firing spot', () => {
    expect(firing('attackMove')).toBeGreaterThanOrEqual(90);
  });

  it('units standing idle behind friends who are fighting come and help', () => {
    expect(firing('idle')).toBeGreaterThanOrEqual(90);
  });

  /** Two armies of 200 in the Battle lab, mine sent on an attack move. */
  function armies(opponent: number, kinds: [string, string]): World {
    const setup: MatchSetup = { kind: 'lab', map: MAP_OPEN, opponent, armies: [[[unit(kinds[0]), 200]], [[unit(kinds[1]), 200]]] };
    const w = new World(5, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [FACTION_CIVIL, FACTION_MECHANICAL], setup);
    const mine = [...Array(w.unitCount).keys()].filter((i) => w.alive[i] && w.team[i] === 0);
    const foe = [...Array(w.unitCount).keys()].filter((i) => w.alive[i] && w.team[i] === 1)[100]!;
    w.applyCommand({ kind: CMD_MOVE, units: mine, x: w.x[foe]!, y: w.y[foe]!, mode: MOVE_ATTACK });
    return w;
  }
  /** Percent of a side's living units that are in range of their target. */
  function busy(w: World, team: number): number {
    let all = 0;
    let n = 0;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.team[i] !== team) continue;
      all++;
      const t = w.target[i]!;
      if (t >= 0 && F.distance(w.x[i]!, w.y[i]!, w.x[t]!, w.y[t]!) <= w.rangeOf(i)) n++;
    }
    return Math.trunc((n * 100) / all);
  }

  it('in a fight of 200 against 200, the rear rows are in it within 16 seconds, on both sides', () => {
    for (const kinds of [['hardhat', 'rivetman'], ['compactor', 'bulwark']] as [string, string][]) {
      const w = armies(1, kinds);
      steps(w, 270);
      expect(busy(w, 0)).toBeGreaterThanOrEqual(85);
      expect(busy(w, 1)).toBeGreaterThanOrEqual(85);
    }
  }, 20_000);

  it('an army that holds its ground sends its rear rows forward too', () => {
    const w = armies(0, ['hardhat', 'rivetman']);
    steps(w, 180);
    expect(busy(w, 1)).toBeGreaterThanOrEqual(70);
  });

  it('one enemy scout does not pull a whole army out of formation', () => {
    const w = field();
    const mine: number[] = [];
    for (let k = 0; k < 100; k++) mine.push(w.addUnit(0, unit('hardhat'), F.fromInt(50) + (k % 10) * 1800, F.fromInt(60) + Math.trunc(k / 10) * 1800));
    const scout = w.addUnit(1, unit('bulwark'), at(75), at(60));
    w.hp[scout] = 1_000_000;
    w.applyCommand({ kind: CMD_MOVE, units: mine, x: at(100), y: at(68), mode: MOVE_ATTACK });
    steps(w, 150);
    expect(mine.filter((u) => w.target[u] === scout).length).toBeLessThan(70);
  });
});

describe('open ground', () => {
  /** What `near` should say, worked out the long way. */
  const expected = (w: World): number[] => {
    const m = w.map;
    const out: number[] = [];
    for (let c = 0; c < m.near.length; c++) {
      const [x, y] = [c % m.width, Math.floor(c / m.width)];
      let any = 0;
      for (let ty = Math.max(0, y - 1); ty <= Math.min(m.height - 1, y + 1); ty++) {
        for (let tx = Math.max(0, x - 1); tx <= Math.min(m.width - 1, x + 1); tx++) {
          const t = ty * m.width + tx;
          if (m.blocked[t] || m.fence[t] || m.ground.kind[t] === ROUGH) any = 1;
        }
      }
      out.push(any);
    }
    return out;
  };

  it('knows which tiles have nothing in the way, also after walls go up and come down', () => {
    const w = field();
    expect([...w.map.near]).toEqual(expected(w));
    const ids = wall(w, 30, 30, 34, 31);
    expect([...w.map.near]).toEqual(expected(w));
    const b = w.base! as unknown as Raw;
    ids.forEach((id) => b.removeBuilding(id));
    b.mapChanged();
    expect([...w.map.near]).toEqual(expected(w));
  });
});
