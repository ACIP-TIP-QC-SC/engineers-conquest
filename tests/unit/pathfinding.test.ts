import { describe, expect, it } from 'vitest';
import { DIR_GOAL, DIR_NONE, DIR_X, DIR_Y, FlowFieldBuilder, FlowFieldCache } from '../../src/sim/flowfield';
import { flatGround } from '../../src/sim/terrain';
import { TileMap } from '../../src/sim/map';
import { CONFIG } from '../../src/sim/config';

const map = new TileMap(flatGround(CONFIG.map.tiles, CONFIG.map.rocks), CONFIG.map.spawns[0][1] * CONFIG.map.tiles + CONFIG.map.spawns[0][0]);
const size = map.width;

/** Follows a field from a start tile; returns the number of steps, or -1 if it gets stuck. */
function walk(dir: Uint8Array, start: number): number {
  let c = start;
  for (let steps = 0; steps < size * size; steps++) {
    const d = dir[c]!;
    if (d === DIR_GOAL) return steps;
    if (d === DIR_NONE) return -1;
    const tx = (c % size) + DIR_X[d]!;
    const ty = Math.floor(c / size) + DIR_Y[d]!;
    if (map.isBlocked(tx, ty)) return -1;
    c = ty * size + tx;
  }
  return -1;
}

describe('flow-field pathfinding', () => {
  it('leads every reachable tile to the goal without entering rock', () => {
    const goal = 64 * size + 40;
    const field = new FlowFieldBuilder(map).build(goal);
    for (let c = 0; c < size * size; c++) {
      if (!map.reachable[c]) continue;
      expect(walk(field.dir, c)).toBeGreaterThanOrEqual(0);
    }
  });

  it('routes around a rock rather than through it', () => {
    // The centre rock covers tiles 60..67 on both axes.
    const goal = 64 * size + 70;
    const field = new FlowFieldBuilder(map).build(goal);
    const steps = walk(field.dir, 64 * size + 57);
    expect(steps).toBeGreaterThan(13); // a straight line would be 13 steps
  });

  it('marks rock tiles as unreachable', () => {
    const field = new FlowFieldBuilder(map).build(10 * size + 10);
    expect(field.dir[64 * size + 64]).toBe(DIR_NONE);
  });

  it('keeps a fixed number of fields in its cache', () => {
    const cache = new FlowFieldCache(map, 3);
    for (let i = 0; i < 6; i++) cache.build(20 * size + 20 + i, i);
    expect(cache.size).toBe(3);
    expect(cache.get(20 * size + 25, 6)).toBeDefined();
    expect(cache.get(20 * size + 20, 6)).toBeUndefined();
  });
});
