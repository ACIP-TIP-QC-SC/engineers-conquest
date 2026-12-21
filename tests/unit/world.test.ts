import { describe, expect, it } from 'vitest';
import { EV_DESTROYED, EV_FIRED, EVENT_STRIDE, MAP_TILES, World } from '../../src/sim/world';
import * as F from '../../src/sim/fixed';

function run(seed: number, units: number, ticks: number): World {
  const world = new World(seed, units);
  for (let i = 0; i < ticks; i++) world.step();
  return world;
}

describe('game rules are repeatable', () => {
  it('gives an identical result for the same seed', () => {
    expect(run(123, 300, 900).checksum()).toBe(run(123, 300, 900).checksum());
  });

  it('gives a different result for a different seed', () => {
    expect(run(123, 50, 100).checksum()).not.toBe(run(124, 50, 100).checksum());
  });

  // A fixed "golden" value: if this changes, the rules changed, and old
  // replays and saves would play out differently. Update it on purpose only.
  it('matches the recorded result', () => {
    expect(run(20261221, 300, 900).checksum()).toMatchInlineSnapshot(`1962410547`);
  });
});

describe('stress-test battle', () => {
  it('keeps every tank on the map and out of rock', () => {
    const world = run(5, 300, 900);
    for (let i = 0; i < world.unitCount; i++) {
      if (!world.alive[i]) continue;
      const x = world.x[i]!;
      const y = world.y[i]!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(F.fromInt(MAP_TILES));
      expect(y).toBeLessThanOrEqual(F.fromInt(MAP_TILES));
      expect(world.map.isBlocked(x >> F.FRACTION_BITS, y >> F.FRACTION_BITS)).toBe(false);
    }
  });

  it('spreads tanks out instead of letting them pile up', () => {
    const world = run(6, 300, 600);
    const minSep = world.config.tank.radius; // half the target spacing
    let overlapping = 0;
    for (let i = 0; i < world.unitCount; i++) {
      for (let j = i + 1; j < world.unitCount; j++) {
        if (!world.alive[i] || !world.alive[j]) continue;
        if (F.distance(world.x[i]!, world.y[i]!, world.x[j]!, world.y[j]!) < minSep) overlapping++;
      }
    }
    expect(overlapping).toBeLessThan(world.unitCount * 0.05);
  });

  it('fights: tanks fire, take damage, are destroyed and come back', () => {
    const world = new World(7, 300);
    let fired = 0;
    let destroyed = 0;
    for (let t = 0; t < 1800; t++) {
      world.step();
      for (let e = 0; e < world.eventCount; e++) {
        const type = world.events[e * EVENT_STRIDE];
        if (type === EV_FIRED) fired++;
        if (type === EV_DESTROYED) destroyed++;
      }
    }
    expect(fired).toBeGreaterThan(500);
    expect(destroyed).toBeGreaterThan(20);
    // Respawns keep most of the army on the field.
    let alive = 0;
    for (let i = 0; i < world.unitCount; i++) alive += world.alive[i]!;
    expect(alive).toBeGreaterThan(world.unitCount * 0.6);
  });

  it('updates 300 tanks well inside the 24 ms budget', () => {
    const world = run(8, 300, 300); // warm up
    const times: number[] = [];
    for (let t = 0; t < 300; t++) {
      const s = performance.now();
      world.step();
      times.push(performance.now() - s);
    }
    times.sort((a, b) => a - b);
    const p99 = times[Math.floor(times.length * 0.99)]!;
    // Build machines are faster than the iPad, so hold them to a third of the budget.
    expect(p99).toBeLessThan(8);
  });
});
