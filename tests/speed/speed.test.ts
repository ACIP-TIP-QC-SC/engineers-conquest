import { describe, expect, it } from 'vitest';
import * as F from '../../src/sim/fixed';
import { CMD_MOVE, MOVE_ATTACK } from '../../src/sim/commands';
import { PLAYER_TEAM, World } from '../../src/sim/world';

/**
 * How long one rules update takes. `npm test` runs this file on its own after the other tests:
 * beside them it would measure how busy the computer is.
 *
 * Each battle is measured three times from the same start, so every round does the same work, and
 * the best round counts. Something else on the computer slows one round; slower rules slow all three.
 */
function slowest(start: () => World): number {
  const rounds = [0, 1, 2].map(() => {
    const w = start();
    const times: number[] = [];
    for (let t = 0; t < 300; t++) {
      const s = performance.now();
      w.step();
      times.push(performance.now() - s);
    }
    times.sort((a, b) => a - b);
    return times[Math.floor(times.length * 0.99)]!;
  });
  return Math.min(...rounds);
}

// Build machines are faster than the iPad, so hold them to a third of the 24 ms budget.
describe('99 of 100 rules updates take under 8 ms', () => {
  it('with 300 tanks fighting', () => {
    const p99 = slowest(() => {
      const w = new World(8, 300);
      for (let t = 0; t < 300; t++) w.step();
      return w;
    });
    expect(p99).toBeLessThan(8);
  });

  it('with 500 tanks under orders', () => {
    const p99 = slowest(() => {
      const w = new World(8, 500, 'play');
      const units: number[] = [];
      for (let i = 0; i < w.unitCount && units.length < 250; i++) if (w.team[i] === PLAYER_TEAM) units.push(i);
      w.applyCommand({ kind: CMD_MOVE, units, x: F.fromInt(70), y: F.fromInt(50), mode: MOVE_ATTACK });
      for (let t = 0; t < 200; t++) w.step();
      return w;
    });
    expect(p99).toBeLessThan(8);
  });
});
