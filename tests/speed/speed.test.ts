import { describe, expect, it } from 'vitest';
import * as F from '../../src/sim/fixed';
import { CMD_MOVE, MOVE_ATTACK } from '../../src/sim/commands';
import { COMBAT, ECONOMY, FACTION_CHEMICAL, FACTION_ELECTRICAL, MAP_OPEN, OPEN_GROUND, UNITS } from '../../src/sim/catalog';
import { CONFIG } from '../../src/sim/config';
import { PLAYER_TEAM, World, matchConfig } from '../../src/sim/world';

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

  it('with 250 against 250 units whose lightning jumps', () => {
    const army = (id: string, n: number): [number, number] => [UNITS.findIndex((u) => u.id === id), n];
    const side = (): [number, number][] => [army('voltRifleman', 100), army('arcRover', 75), army('stormcoilTank', COMBAT.lab.maxPerSide - 175)];
    const p99 = slowest(() => {
      const w = new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [FACTION_ELECTRICAL, FACTION_ELECTRICAL], {
        kind: 'lab',
        map: MAP_OPEN,
        opponent: 1,
        armies: [side(), side()],
        fog: 1,
      });
      // Until the armies meet.
      for (let t = 0; t < 240; t++) w.step();
      return w;
    });
    expect(p99).toBeLessThan(8);
  }, 30_000);

  it('with 250 against 250 units in clouds of gas', () => {
    const army = (id: string, n: number): [number, number] => [UNITS.findIndex((u) => u.id === id), n];
    const p99 = slowest(() => {
      const w = new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [FACTION_CHEMICAL, FACTION_ELECTRICAL], {
        kind: 'lab',
        map: MAP_OPEN,
        opponent: 1,
        armies: [
          [army('sprayer', 150), army('acidGrenadier', 60), army('maskedTrooper', COMBAT.lab.maxPerSide - 210)],
          [army('voltRifleman', 150), army('arcRover', 50), army('stormcoilTank', COMBAT.lab.maxPerSide - 200)],
        ],
        fog: 1,
      });
      // Until the armies meet.
      for (let t = 0; t < 240; t++) w.step();
      return w;
    });
    expect(p99).toBeLessThan(8);
  }, 30_000);
});
