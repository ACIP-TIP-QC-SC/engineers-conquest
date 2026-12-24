import { describe, expect, it } from 'vitest';
import { BUILDINGS, FACTIONS, MAPS, MAP_CANYON, MAP_CRATER, MAP_DELTA, MAP_JUNCTION, isForFour, labCapOf, playerCapOf, unitCapOf, type MapDef } from '../../src/sim/catalog';
import { FlowFieldBuilder } from '../../src/sim/flowfield';
import { DIR_X, DIR_Y, HAUL, SMALL, TileMap, WIDE } from '../../src/sim/map';
import { B_DONE, canPlace, PLACE_BLOCKED, PLACE_BRIDGE, PLACE_OK, PLACE_SLOPE } from '../../src/sim/placement';
import { BRIDGE, CLIFF, FOREST, GROUND, RAMP, WATER, allRects, buildGround, inShape, type TerrainDef } from '../../src/sim/terrain';

const mapOf = (m: MapDef): TileMap => new TileMap(m.ground, m.hq[0][1] * m.width + m.hq[0][0]);
const cellOf = (m: MapDef, x: number, y: number): number => y * m.width + x;
const middle = (m: MapDef, p: number): number => cellOf(m, m.hq[p]![0] + 2, m.hq[p]![1] + 2);

/** Distance along the route between two tiles, in fifths of a tile, or -1. */
function wayLength(map: TileMap, from: number, to: number, cls: number): number {
  const field = new FlowFieldBuilder(map).build(to, cls);
  let c = from;
  let sum = 0;
  for (let k = 0; k < 4 * (map.width + map.height); k++) {
    const d = field.dir[c]!;
    if (c === to) return sum;
    if (d > 7) return -1;
    sum += d > 3 ? 7 : 5;
    c += DIR_X[d]! + DIR_Y[d]! * map.width;
  }
  return -1;
}

const matchMaps = MAPS.filter((m) => m.fields.length > 0);

describe.each(matchMaps.map((m) => [m.name, m] as const))('the map %s', (_name, m) => {
  const map = mapOf(m);
  const g = m.ground;

  it('is the same turned half a turn (for five: mirrored left to right), so neither start has an edge', () => {
    const { across } = m.shapes;
    const last = m.width * m.height - 1;
    for (let c = 0; c <= last; c++) {
      const o = across ? c - (c % m.width) + m.width - 1 - (c % m.width) : last - c;
      if (g.kind[c] !== g.kind[o] || g.level[c] !== g.level[o]) throw new Error(`tile ${c % m.width}, ${Math.trunc(c / m.width)} differs`);
    }
    for (const f of m.fields) {
      const y = across ? f.y : m.height - 1 - f.y;
      expect(m.fields.some((o) => o.amount === f.amount && Math.abs(o.x - (m.width - 1 - f.x)) <= 5 && Math.abs(o.y - y) <= 5)).toBe(true);
    }
  });

  it('lets a harvester reach every field and both bases, never over rough ground', () => {
    const home = map.region[HAUL][middle(m, 0)];
    expect(home).toBeGreaterThanOrEqual(0);
    for (let p = 1; p < m.hq.length; p++) expect(map.region[HAUL][middle(m, p)]).toBe(home);
    for (const f of m.fields) expect([f.x, f.y, map.region[HAUL][cellOf(m, f.x, f.y)]]).toEqual([f.x, f.y, home]);
  });

  it('has fields on open ground, off the roads', () => {
    for (const f of m.fields) {
      for (let y = f.y - f.radius; y <= f.y + f.radius; y++) {
        for (let x = f.x - f.radius; x <= f.x + f.radius; x++) {
          if ((x - f.x) ** 2 + (y - f.y) ** 2 > f.radius ** 2) continue;
          expect([x, y, g.kind[cellOf(m, x, y)]]).toEqual([x, y, GROUND]);
        }
      }
    }
  });

  it('has no single ramp that is the only way between the bases', () => {
    for (let shut = 1; shut <= g.ramps.length; shut++) {
      const rock = g.rock.map((v, c) => (g.rampOf[c] === shut ? 1 : v));
      const without = new TileMap({ ...g, rock }, middle(m, 0));
      expect(without.region[HAUL][middle(m, 1)]).toBe(without.region[HAUL][middle(m, 0)]);
    }
  });

  it('has no single bridge that is the only way between the bases, and bridges fourteen tiles wide that join land', () => {
    for (const [x, y, w, h] of allRects(m.shapes, m.shapes.bridges)) {
      const on = (c: number): boolean => c % m.width >= x && c % m.width < x + w && c >= y * m.width && c < (y + h) * m.width;
      const rock = g.rock.map((v, c) => (g.kind[c] === BRIDGE && on(c) ? 1 : v));
      const without = new TileMap({ ...g, rock }, middle(m, 0));
      expect(without.region[HAUL][middle(m, 1)]).toBe(without.region[HAUL][middle(m, 0)]);
      expect(Math.min(w, h)).toBe(14);
      // Open ground at each end, ten tiles deep, so an army can gather and spread out there.
      for (const end of [0, 1]) {
        let open = 0;
        for (let k = 0; k < 14; k++) {
          for (let d = 1; d <= 10; d++) {
            const [tx, ty] = h > w ? [x + k, end ? y + h - 1 + d : y - d] : [end ? x + w - 1 + d : x - d, y + k];
            if (!g.rock[cellOf(m, tx, ty)]) open++;
          }
        }
        expect([x, y, end, open >= 120]).toEqual([x, y, end, true]);
      }
    }
  });

  it('has ramps at least eight tiles wide between their cliffs, joined to high ground at the top and low ground below', () => {
    for (const [x, y, w, h, side] of g.ramps) {
      const across = side === 'N' || side === 'S';
      const wide = across ? w : h;
      let open = 0;
      for (let k = 0; k < wide; k++) {
        const [tx, ty] = across ? [x + k, side === 'N' ? y - 1 : y + h] : [side === 'W' ? x - 1 : x + w, y + k];
        const [bx, by] = across ? [x + k, side === 'N' ? y + h : y - 1] : [side === 'W' ? x + w : x - 1, y + k];
        if (k === 0 || k === wide - 1) continue;
        expect(g.level[cellOf(m, tx!, ty!)]).toBe(1);
        expect(g.level[cellOf(m, bx!, by!)]).toBe(0);
        if (!g.rock[cellOf(m, tx!, ty!)] && !g.rock[cellOf(m, bx!, by!)]) open++;
      }
      expect(open).toBeGreaterThanOrEqual(8);
    }
  });

  it('has room for a base at each start', () => {
    for (let p = 0; p < m.hq.length; p++) {
      const c = middle(m, p);
      const cx = c % m.width;
      const cy = (c - cx) / m.width;
      let free = 0;
      for (let y = Math.max(0, cy - 26); y <= Math.min(m.height - 1, cy + 26); y++) {
        for (let x = Math.max(0, cx - 26); x <= Math.min(m.width - 1, cx + 26); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= 26 * 26 && !g.noBuild[cellOf(m, x, y)] && g.level[cellOf(m, x, y)] === g.level[c]) free++;
        }
      }
      expect(free).toBeGreaterThanOrEqual(1000);
    }
  });

  it('has tech buildings on open, level ground with room round them, away from the bases, that soldiers of every player can reach', () => {
    expect(m.tech.length).toBeGreaterThanOrEqual(6);
    const home = map.region[SMALL][middle(m, 0)];
    for (const t of m.tech) {
      const { id, w, h } = BUILDINGS[t.type]!;
      const level = g.level[cellOf(m, t.x, t.y)];
      for (let y = t.y - 2; y < t.y + h + 2; y++) {
        for (let x = t.x - 2; x < t.x + w + 2; x++) {
          const c = cellOf(m, x, y);
          expect([id, x, y, g.noBuild[c], g.level[c], map.region[SMALL][c]]).toEqual([id, x, y, 0, level, home]);
          for (const f of m.fields) expect([id, x, y, (x - f.x) ** 2 + (y - f.y) ** 2 > f.radius ** 2]).toEqual([id, x, y, true]);
        }
      }
      for (const [hx, hy] of m.hq) expect([id, Math.hypot(t.x - hx, t.y - hy) >= 20]).toEqual([id, true]);
      for (const [x, y, w2, h2] of allRects(m.shapes, m.shapes.bridges)) {
        const gap = Math.max(x - (t.x + w), t.x - (x + w2), y - (t.y + h), t.y - (y + h2));
        expect([id, gap >= 6]).toEqual([id, true]);
      }
    }
    // As many for each start: every one has another across the map (or is its own).
    for (const t of m.tech) {
      const { w, h } = BUILDINGS[t.type]!;
      expect(m.tech.some((o) => o.type === t.type && Math.abs(o.x - (m.width - w - t.x)) <= 1 && Math.abs(o.y - (m.shapes.across ? t.y : m.height - h - t.y)) <= 1)).toBe(true);
    }
  });

  it('gives both sides ways of the same length', () => {
    const there = wayLength(map, middle(m, 0), middle(m, 1), WIDE);
    const back = wayLength(map, middle(m, 1), middle(m, 0), WIDE);
    expect(there).toBeGreaterThan(0);
    expect(Math.abs(there - back)).toBeLessThanOrEqual(there * 0.02);
  });
});

describe('a map for four players', () => {
  const m = MAPS[MAP_CANYON]!;
  const g = m.ground;

  it('is the same mirrored left to right and top to bottom, so all four starts are equal', () => {
    expect(isForFour(m)).toBe(true);
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const c = cellOf(m, x, y);
        for (const o of [cellOf(m, m.width - 1 - x, y), cellOf(m, x, m.height - 1 - y)]) {
          if (g.kind[c] !== g.kind[o] || g.level[c] !== g.level[o]) throw new Error(`tile ${x}, ${y} differs`);
        }
      }
    }
    expect(m.hq).toEqual([
      [26, 24],
      [210, 132],
      [210, 24],
      [26, 132],
    ]);
    expect(m.fields.length).toBe(20);
  });

  it('gives every start the same way to its neighbours', () => {
    const map = mapOf(m);
    const across = wayLength(map, middle(m, 0), middle(m, 2), WIDE);
    const down = wayLength(map, middle(m, 0), middle(m, 3), WIDE);
    expect(across).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(0);
    for (const [from, to, way] of [
      [3, 1, across],
      [2, 1, down],
    ] as const) {
      expect(Math.abs(wayLength(map, middle(m, from), middle(m, to), WIDE) - way)).toBeLessThanOrEqual(way * 0.02);
    }
  });

  it('holds twice the units of a map for two', () => {
    expect([unitCapOf(MAPS[0]!), unitCapOf(m)]).toEqual([512, 1024]);
    expect([labCapOf(MAPS[0]!), labCapOf(m)]).toEqual([250, 500]);
  });
});

describe('the trees of Timber Valley', () => {
  const m = MAPS.find((k) => k.name === 'Timber Valley')!;
  const g = m.ground;
  const trees = [...g.kind.keys()].filter((c) => g.kind[c] === FOREST);

  it('stand all over the map, stop units and buildings, and let shots through', () => {
    expect(trees.length).toBeGreaterThan(1000);
    for (const c of trees) expect([g.rock[c], g.noBuild[c]! > 0, g.stops[c]]).toEqual([1, true, 0]);
    // Every square of 40 tiles has some.
    const squares = new Set(trees.map((c) => `${Math.trunc((c % m.width) / 40)},${Math.trunc(c / m.width / 40)}`));
    expect(squares.size).toBe(24);
  });

  it('leave room between them for a tank, and none close to an HQ', () => {
    const map = mapOf(m);
    let shut = 0;
    let open = 0;
    for (let c = 0; c < g.kind.length; c++) {
      if (g.rock[c]) continue;
      // Nobody is shut in, and tanks miss out only on nooks of a tile or so.
      expect(map.region[SMALL][c]).toBe(map.mainRegion[SMALL]);
      open++;
      if (map.region[WIDE][c] !== map.mainRegion[WIDE]) shut++;
    }
    expect(shut / open).toBeLessThan(0.01);
    for (let p = 0; p < m.hq.length; p++) {
      const h = middle(m, p);
      for (const c of trees) expect(Math.hypot((c % m.width) - (h % m.width), Math.trunc(c / m.width) - Math.trunc(h / m.width))).toBeGreaterThan(15);
    }
  });
});

describe.each([
  [MAP_CRATER, 5],
  [MAP_DELTA, 6],
  [MAP_JUNCTION, 8],
] as const)('map %i, for %i players', (k, players) => {
  const m = MAPS[k]!;
  /** The starts in the order they lie round the middle of the map. */
  const ring = m.hq.map((_, p) => p).sort((a, b) => angle(a) - angle(b));
  function angle(p: number): number {
    return Math.atan2(m.hq[p]![1] + 2 - m.height / 2, m.hq[p]![0] + 2 - m.width / 2);
  }
  const far = (x: number, y: number, p: number): number => Math.hypot(m.hq[p]![0] + 2 - x, m.hq[p]![1] + 2 - y);

  it('has a start for each player, with ways of much the same length to both neighbours', () => {
    expect(m.hq.length).toBe(players);
    expect(new Set(m.hq.map(String)).size).toBe(players);
    const map = mapOf(m);
    const ways = ring.map((p, n) => wayLength(map, middle(m, p), middle(m, ring[(n + 1) % players]!), WIDE));
    expect(Math.min(...ways)).toBeGreaterThan(5 * 85);
    expect(Math.max(...ways) / Math.min(...ways)).toBeLessThan(1.35);
  });

  it('gives each start two fields of its own close by, and as many within reach as the others', () => {
    const near = m.hq.map((_, p) => m.fields.filter((f) => far(f.x, f.y, p) < 28).length);
    const reach = m.hq.map((_, p) => m.fields.filter((f) => far(f.x, f.y, p) < 58).length);
    expect(Math.min(...near)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...reach) - Math.min(...reach)).toBeLessThanOrEqual(2);
  });

  it('shares out 1,000 units', () => {
    expect(playerCapOf(players) * players).toBeLessThanOrEqual(1000);
    expect(unitCapOf(m)).toBeGreaterThan(playerCapOf(players) * players);
    expect(labCapOf(m)).toBe(500);
  });
});

describe('water and bridges', () => {
  const g = buildGround({
    width: 40,
    height: 20,
    islands: [
      [
        [0, 0],
        [12, 0],
        [12, 20],
        [0, 20],
      ],
      [
        [28, 0],
        [40, 0],
        [40, 20],
        [28, 20],
      ],
    ],
    bridges: [[11, 4, 18, 10]],
  });
  const at = (x: number, y: number): number => y * 40 + x;

  it('makes everything outside the islands water, which a bridge crosses', () => {
    expect(g.kind[at(20, 1)]).toBe(WATER);
    expect(g.kind[at(20, 8)]).toBe(BRIDGE);
    expect(g.kind[at(11, 8)]).toBe(GROUND); // the end of a bridge on land is land
    const map = new TileMap(g, at(4, 8));
    expect(map.region[HAUL][at(4, 8)]).toBe(map.region[HAUL][at(36, 8)]);
    // Water stops units but no shots.
    expect(g.rock[at(20, 1)]).toBe(1);
    expect(g.stops[at(20, 1)]).toBe(0);
  });

  it('takes no building on a bridge', () => {
    const w = { width: 40, height: 20, noBuild: g.noBuild, buildings: [{ type: FACTIONS[0]!.hq, owner: 0, tx: 5, ty: 6, state: B_DONE }], fields: [] };
    const power = BUILDINGS.findIndex((b) => b.role === 'power' && b.faction === 0);
    expect(canPlace(w, 0, 0, power, 13, 7)).toBe(PLACE_BRIDGE);
    expect(canPlace(w, 0, 0, power, 9, 12)).toBe(PLACE_OK);
  });
});

describe('terrain', () => {
  // A plateau on the left, with one ramp out of it to the right.
  const def: TerrainDef = {
    width: 40,
    height: 40,
    plateaus: [
      [
        [0, 0],
        [16, 0],
        [16, 40],
        [0, 40],
      ],
    ],
    ramps: [[16, 14, 6, 12, 'W']],
    mountains: [
      [
        [30, 4],
        [34, 4],
        [34, 8],
        [30, 8],
      ],
    ],
    rough: [
      [
        [26, 0],
        [28, 0],
        [28, 40],
        [26, 40],
      ],
    ],
  };
  const g = buildGround(def);
  const at = (x: number, y: number): number => y * 40 + x;
  const map = new TileMap(g, at(4, 4));

  it('closes the rim of a plateau and the two outer lanes of a ramp', () => {
    expect(g.kind[at(15, 5)]).toBe(CLIFF);
    expect(g.rock[at(15, 5)]).toBe(1);
    expect(g.rock[at(14, 5)]).toBe(0);
    expect(g.kind[at(18, 14)]).toBe(CLIFF);
    expect(g.kind[at(18, 25)]).toBe(CLIFF);
    expect(g.kind[at(18, 20)]).toBe(RAMP);
    // The rim opens where the ramp joins it.
    expect(g.rock[at(15, 20)]).toBe(0);
    // The edge of the map is no cliff.
    expect(g.rock[at(0, 5)]).toBe(0);
  });

  it('sends units over the ramp, not over the cliff', () => {
    const direct = 5 * (25 - 8);
    const way = wayLength(map, at(8, 4), at(25, 4), WIDE);
    expect(way).toBeGreaterThan(direct * 1.5);
    const field = new FlowFieldBuilder(map).build(at(25, 4), SMALL);
    for (let c = at(8, 4), k = 0; c !== at(25, 4) && k < 200; k++) {
      const d = field.dir[c]!;
      c += DIR_X[d]! + DIR_Y[d]! * 40;
      expect(g.rock[c]).toBe(0);
    }
  });

  it('stops harvesters at rough ground, but not other vehicles', () => {
    expect(map.region[WIDE][at(24, 4)]).toBe(map.region[WIDE][at(36, 20)]);
    expect(map.region[HAUL][at(24, 4)]).not.toBe(map.region[HAUL][at(36, 20)]);
  });

  it('takes no building on a ramp, a cliff or a mountain, and none across two levels', () => {
    const hq = FACTIONS[0]!.hq;
    const built = { type: hq, owner: 0, tx: 4, ty: 20, state: B_DONE };
    const w = { width: 40, height: 40, noBuild: g.noBuild, buildings: [built], fields: [] };
    const power = BUILDINGS.findIndex((b) => b.role === 'power' && b.faction === 0);
    expect(canPlace(w, 0, 0, power, 10, 20)).toBe(PLACE_OK);
    expect(canPlace(w, 0, 0, power, 18, 18)).toBe(PLACE_SLOPE);
    expect(canPlace(w, 0, 0, power, 14, 5)).toBe(PLACE_SLOPE);
    expect(canPlace(w, 0, 0, power, 31, 5)).toBe(PLACE_BLOCKED);
    for (let x = 1; x < 26; x++) {
      const levels = new Set([0, 1].map((k) => g.level[at(x + k, 28)]));
      if (levels.size > 1) expect(canPlace(w, 0, 0, power, x, 28)).toBe(PLACE_SLOPE);
    }
  });

  it('knows which tile middles are inside a shape, corners and edges included', () => {
    const square = [
      [2, 2],
      [5, 2],
      [5, 5],
      [2, 5],
    ] as const;
    let n = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (inShape(square, x, y)) n++;
    expect(n).toBe(9);
  });
});
