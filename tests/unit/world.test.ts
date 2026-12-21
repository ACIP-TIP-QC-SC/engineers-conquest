import { describe, expect, it } from 'vitest';
import { MAP_TILES, World } from '../../src/sim/world';

function run(seed: number, units: number, ticks: number): World {
  const world = new World(seed, units);
  for (let i = 0; i < ticks; i++) world.step();
  return world;
}

describe('game rules are repeatable', () => {
  it('gives an identical result for the same seed and commands', () => {
    expect(run(123, 300, 900).checksum()).toBe(run(123, 300, 900).checksum());
  });

  it('gives a different result for a different seed', () => {
    expect(run(123, 50, 100).checksum()).not.toBe(run(124, 50, 100).checksum());
  });

  // A fixed "golden" value: if this changes, the rules changed, and old
  // replays and saves would play out differently. Update it on purpose only.
  it('matches the recorded result', () => {
    expect(run(20261221, 300, 900).checksum()).toMatchInlineSnapshot(`2726401802`);
  });

  it('keeps units on the map', () => {
    const world = run(5, 200, 600);
    const pos = new Float32Array(world.unitCount * 2);
    world.writePositions(pos);
    for (const v of pos) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(MAP_TILES);
    }
  });

  it('adds and removes units without changing the others', () => {
    const world = new World(9, 10);
    const before = new Float32Array(20);
    world.writePositions(before);
    world.setUnitCount(25);
    world.setUnitCount(10);
    const after = new Float32Array(20);
    world.writePositions(after);
    expect(after).toEqual(before);
  });
});
