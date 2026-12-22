import { describe, expect, it } from 'vitest';
import { ECONOMY, MAPS, UNITS } from '../../src/sim/catalog';
import { CMD_MOVE, MOVE_ATTACK } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { World, matchConfig } from '../../src/sim/world';

/** Armies and harvesters on the real maps. */

const type = (id: string): number => UNITS.findIndex((u) => u.id === id);
const matchMaps = MAPS.flatMap((m, k) => (m.fields.length > 0 ? [[m.name, k] as const] : []));

function lab(map: number): World {
  return new World(3, 512, 'match', matchConfig(CONFIG, MAPS[map]!), [0, 1], { kind: 'lab', map, opponent: 0, armies: [[], []], fog: 1 });
}

/** `n` units of side `team` in rows round its HQ. */
function army(w: World, map: number, team: number, n: number): number[] {
  const [hx, hy] = MAPS[map]!.hq[team]!;
  return Array.from({ length: n }, (_, k) => {
    const [x, y] = w.snapToReachable(w.clampX((hx - 15 + (k % 20) * 1.6) * F.ONE), w.clampY((hy - 8 + Math.trunc(k / 20) * 1.6) * F.ONE))!;
    return w.addUnit(team, type((team === 0 ? ['hardhat', 'hardhat', 'compactor'] : ['rivetman', 'strider', 'bulwark'])[k % 3]!), x, y);
  });
}

/** Updates until half of `n` units have crossed the map to the other start. */
function crossing(map: number, n: number): number {
  const w = lab(map);
  const units = army(w, map, 0, n);
  const [x, y] = MAPS[map]!.hq[1];
  w.applyCommand({ kind: CMD_MOVE, units, x: x * F.ONE, y: y * F.ONE });
  for (let t = 1; t <= 6000; t++) {
    w.step();
    if (t % 15) continue;
    if (units.filter((u) => F.distance(w.x[u]!, w.y[u]!, x * F.ONE, y * F.ONE) < 22 * F.ONE).length * 2 >= n) return t;
  }
  return Infinity;
}

describe.each(matchMaps)('playing on %s', (_name, map) => {
  it('half of a hundred units cross it in at most 1.4 times what one soldier takes', () => {
    const one = crossing(map, 1);
    const hundred = crossing(map, 100);
    expect(one).toBeLessThan(6000);
    expect(hundred / one).toBeLessThanOrEqual(1.4);
  }, 60_000);

  it("the computer's harvester works a field, and side 1 gets to the player's base", () => {
    const w = new World(1, ECONOMY.unitCap, 'match', matchConfig(CONFIG, MAPS[map]!), [0, 1], { kind: 'base', map, opponent: 1, armies: [[], []], fog: 1 });
    const hq = w.base!.buildings.findIndex((b) => b.owner === 0);
    const full = w.base!.buildings[hq]!.hp;
    let hit = 0;
    for (let t = 0; t < 15 * 60 * 8 && !hit; t++) {
      w.step();
      if (w.base!.buildings[hq]!.hp < full) hit = t;
    }
    expect(Math.min(...w.base!.fields.map((f) => f.amount / f.max))).toBeLessThan(0.8);
    expect(hit).toBeGreaterThan(15 * 60 * 4);
  }, 60_000);

  it('a save in the middle of a big battle stays small, and reloads exactly', () => {
    const w = lab(map);
    const a = army(w, map, 0, 250);
    const b = army(w, map, 1, 250);
    const { width, height } = MAPS[map]!;
    w.applyCommand({ kind: CMD_MOVE, units: a, x: (width >> 1) * F.ONE, y: (height >> 1) * F.ONE, mode: MOVE_ATTACK });
    w.attackMove(b, (width >> 1) * F.ONE, (height >> 1) * F.ONE);
    for (let t = 0; t < 1300; t++) w.step();
    const text = JSON.stringify(w.saveState());
    expect(text.length).toBeLessThan(1_000_000);
    const again = World.fromSave(JSON.parse(text));
    for (let t = 0; t < 60; t++) {
      w.step();
      again.step();
    }
    expect(again.checksum()).toBe(w.checksum());
  }, 60_000);
});
