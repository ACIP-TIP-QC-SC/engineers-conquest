import { describe, expect, it } from 'vitest';
import { BUILDINGS, FACTION_ELECTRICAL, MAPS, MAP_CRATER, MAP_DELTA, MAP_JUNCTION, UNITS, WEAPONS, playerCapOf, unitCapOf } from '../../src/sim/catalog';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { FOG_CLEAR } from '../../src/sim/fog';
import { B_DONE } from '../../src/sim/placement';
import { WINNER_NONE } from '../../src/sim/base';
import { FLAG_OWNER_MASK, FLAG_OWNER_SHIFT, FLAG_TYPE_SHIFT, UNIT_STRIDE, U_FLAGS, World, matchConfig } from '../../src/sim/world';

/** Matches of five, six and eight. */

const HARD = 3;
const unit = (id: string): number => UNITS.findIndex((u) => u.id === id);

function match(map: number, given: { sides?: number[]; opponent?: number; factions?: number[] } = {}): World {
  const m = MAPS[map]!;
  const { sides = m.hq.map((_, p) => p), opponent = 0, factions = sides.map((_, p) => p % 4) } = given;
  const levels = sides.map((_, p) => (p && opponent ? HARD : 0));
  return new World(5, unitCapOf(m, sides.length), 'match', matchConfig(CONFIG, m), factions, { kind: 'base', map, opponent, armies: [[], []], fog: 1, sides, levels });
}
const steps = (w: World, n: number): void => {
  for (let k = 0; k < n; k++) w.step();
};
function fell(w: World, p: number): void {
  const id = w.base!.buildings.findIndex((b) => b.owner === p && BUILDINGS[b.type]!.role === 'hq');
  w.base!.buildings[id]!.hp = 1;
  w.base!.hurtBuilding(id, WEAPONS[UNITS[unit('coilgunner')]!.weapon]!, 100, p === 1 ? 0 : 1);
}

describe.each([MAP_CRATER, MAP_DELTA, MAP_JUNCTION])('a match of all players on map %i', (map) => {
  it('gets every computer building, tells whose each unit is, and carries on the same after a save', () => {
    const w = match(map, { opponent: 1 });
    const n = MAPS[map]!.hq.length;
    steps(w, 15 * 90);
    for (let p = 1; p < n; p++) expect(w.base!.buildings.filter((b) => b.owner === p && b.state === B_DONE).length).toBeGreaterThanOrEqual(4);
    const out = new Int32Array(w.unitCount * UNIT_STRIDE);
    w.writeUnits(out);
    const owners = new Set<number>();
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i]) continue;
      const flags = out[i * UNIT_STRIDE + U_FLAGS]!;
      expect([(flags >> FLAG_OWNER_SHIFT) & FLAG_OWNER_MASK, flags >> FLAG_TYPE_SHIFT]).toEqual([w.team[i], w.utype[i]]);
      owners.add(w.team[i]!);
    }
    expect(owners.size).toBe(n - 1);
    const back = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
    steps(w, 150);
    steps(back, 150);
    expect(back.checksum()).toBe(w.checksum());
  }, 30_000);
});

describe('eight sides', () => {
  it('each sees its own base and not the next one', () => {
    const w = match(MAP_JUNCTION);
    const m = MAPS[MAP_JUNCTION]!;
    steps(w, 16);
    for (let p = 0; p < 8; p++) {
      const fog = w.writeFog(p);
      m.hq.forEach(([x, y], q) => expect([p, q, fog[(y + 2) * m.width + x + 2] === FOG_CLEAR]).toEqual([p, q, p === q]));
    }
  });

  it('each remembers a live fence as it saw it itself', () => {
    const w = match(MAP_JUNCTION, { factions: Array<number>(8).fill(FACTION_ELECTRICAL) });
    const b = w.base!;
    const pylon = BUILDINGS.findIndex((t) => t.faction === FACTION_ELECTRICAL && t.role === 'fence');
    const [x, y] = [100, 74];
    // Player 0's pylon, linked seven tiles to the right and none down; then each side sees it with another link.
    const at = b.buildings.length;
    b.buildings.push({ ...b.buildings[0]!, type: pylon, owner: 0, tx: x, ty: y, state: B_DONE, hp: 100, queue: [], link: 0, linkSeen: 0, seenBy: 1, ghostFor: 0 });
    for (let side = 1; side < 8; side++) {
      b.buildings[at]!.link = side;
      const scout = w.addUnit(side, unit('voltRifleman'), F.fromInt(x), F.fromInt(y + 2));
      w.fogNow.fill(0);
      w.fogNow[y * w.map.width + x] = 1 << side;
      b.remember();
      w.kill(scout, side, -1);
    }
    for (let side = 1; side < 8; side++) {
      const fence = w.viewOf(side).fence;
      const long = [...fence.subarray(y * w.map.width + x, y * w.map.width + x + 9)].filter(Boolean).length;
      expect([side, long]).toEqual([side, side - 1]);
    }
  });

  it('the last one standing wins, and four teams of two are won together', () => {
    const w = match(MAP_JUNCTION);
    for (const p of [1, 2, 3, 4, 5, 6]) fell(w, p);
    steps(w, 30);
    expect(w.base!.winner).toBe(WINNER_NONE);
    fell(w, 7);
    steps(w, 30);
    expect(w.base!.winner).toBe(0);
    const teams = match(MAP_JUNCTION, { sides: [0, 1, 2, 3, 0, 1, 2, 3] });
    for (const p of [0, 1, 2, 3, 5, 6]) fell(teams, p);
    steps(teams, 30);
    expect(teams.base!.winner).toBe(WINNER_NONE);
    fell(teams, 7);
    steps(teams, 30);
    expect(teams.base!.winner).toBe(0);
  });

  it('share out 1,000 units: 250 each up to four players, then fewer', () => {
    expect([2, 3, 4, 5, 6, 7, 8].map(playerCapOf)).toEqual([250, 250, 250, 200, 166, 142, 125]);
    const w = match(MAP_JUNCTION);
    expect(w.base!.unitCap).toBe(125);
  });
});
