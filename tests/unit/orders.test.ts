import { describe, expect, it } from 'vitest';
import * as F from '../../src/sim/fixed';
import {
  CMD_ATTACK,
  CMD_FORCE_FIRE,
  CMD_GUARD,
  CMD_MOVE,
  CMD_SCATTER,
  CMD_STOP,
  CMD_WAYPOINTS,
  MOVE_ATTACK,
  MOVE_FORCE,
  ORDER_AI,
  ORDER_ATTACK,
  ORDER_FORCE_MOVE,
  ORDER_GUARD,
  ORDER_IDLE,
  ORDER_MOVE,
} from '../../src/sim/commands';
import type { Command, LoggedCommand } from '../../src/sim/commands';
import { EV_ATTACKED, EV_FIRED, EVENT_STRIDE, PLAYER_TEAM, World } from '../../src/sim/world';

const T = (tiles: number): number => F.fromInt(tiles);

function mine(world: World, n = 10): number[] {
  const out: number[] = [];
  for (let i = 0; i < world.unitCount && out.length < n; i++) if (world.team[i] === PLAYER_TEAM) out.push(i);
  return out;
}

function steps(world: World, n: number): void {
  for (let t = 0; t < n; t++) world.step();
}

function centre(world: World, units: number[]): [number, number] {
  let x = 0;
  let y = 0;
  for (const u of units) {
    x += world.x[u]!;
    y += world.y[u]!;
  }
  return [x / units.length / F.ONE, y / units.length / F.ONE];
}

/** A play-mode world with the enemy switched off, to test orders on their own. */
function quiet(n = 20): World {
  const w = new World(42, n * 2, 'play');
  for (let i = 0; i < w.unitCount; i++) {
    if (w.team[i] === PLAYER_TEAM) continue;
    w.alive[i] = 0;
    w.respawn[i] = 1_000_000;
  }
  return w;
}

describe('player orders', () => {
  it('leaves the computer team on squads and the player team idle', () => {
    const w = new World(1, 40, 'play');
    for (let i = 0; i < 40; i++) {
      expect(w.order[i]).toBe(w.team[i] === PLAYER_TEAM ? ORDER_IDLE : ORDER_AI);
    }
  });

  it('moves a group to a spot across rock and spreads it out there', () => {
    const w = quiet();
    const units = mine(w, 10);
    w.applyCommand({ kind: CMD_MOVE, units, x: T(80), y: T(60) });
    expect(w.order[units[0]!]).toBe(ORDER_MOVE);
    let took = 0;
    while (took < 660 && units.some((u) => w.order[u] !== ORDER_IDLE)) {
      w.step();
      took++;
    }
    const [cx, cy] = centre(w, units);
    expect(Math.hypot(cx - 80, cy - 60)).toBeLessThan(4);
    for (const u of units) expect(w.order[u]).toBe(ORDER_IDLE); // arrived
    // Not piled on one spot.
    const xs = units.map((u) => w.x[u]! / F.ONE);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(2);
  });

  it('sends a spot inside rock to the nearest open ground', () => {
    const w = quiet();
    const units = mine(w, 4);
    w.applyCommand({ kind: CMD_MOVE, units, x: T(64), y: T(64) }); // centre rock
    steps(w, 600);
    for (const u of units) expect(w.map.isBlocked(w.x[u]! >> 10, w.y[u]! >> 10)).toBe(false);
    const [cx, cy] = centre(w, units);
    expect(Math.hypot(cx - 64, cy - 64)).toBeLessThan(10);
  });

  it('stops', () => {
    const w = quiet();
    const units = mine(w, 5);
    w.applyCommand({ kind: CMD_MOVE, units, x: T(90), y: T(30) });
    steps(w, 20);
    w.applyCommand({ kind: CMD_STOP, units });
    const before = centre(w, units);
    steps(w, 30);
    for (const u of units) expect(w.order[u]).toBe(ORDER_IDLE);
    const after = centre(w, units);
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(1);
  });

  it('scatters units apart', () => {
    const w = quiet();
    const units = mine(w, 8);
    const spread = (): number => {
      const [cx, cy] = centre(w, units);
      return units.reduce((s, u) => s + Math.hypot(w.x[u]! / F.ONE - cx, w.y[u]! / F.ONE - cy), 0);
    };
    const before = spread();
    w.applyCommand({ kind: CMD_SCATTER, units });
    steps(w, 60);
    expect(spread()).toBeGreaterThan(before);
  });

  it('scatter spreads a packed group well apart', () => {
    const w = quiet(30);
    const units = mine(w, 16);
    w.applyCommand({ kind: CMD_MOVE, units, x: T(60), y: T(70) });
    steps(w, 600);
    const avg = (): number => {
      const [cx, cy] = centre(w, units);
      return units.reduce((s, u) => s + Math.hypot(w.x[u]! / F.ONE - cx, w.y[u]! / F.ONE - cy), 0) / units.length;
    };
    const before = avg();
    w.applyCommand({ kind: CMD_SCATTER, units });
    steps(w, 150);
    expect(avg()).toBeGreaterThan(before + 4);
  });

  it('a large group finishes a queued route without jamming', () => {
    const w = quiet(80);
    const units = mine(w, 60);
    const route = [T(30), T(70), T(64), T(70), T(64), T(40)];
    w.applyCommand({ kind: CMD_WAYPOINTS, units, points: route });
    let done = -1;
    for (let t = 0; t < 4500 && done < 0; t++) {
      w.step();
      if (units.every((u) => w.order[u] === ORDER_IDLE)) done = t;
    }
    expect(done).toBeGreaterThan(0);
    const [cx, cy] = centre(w, units);
    expect(Math.hypot(cx - 64, cy - 40)).toBeLessThan(6);
  });

  it('a very large group passes rocks on a queued route and every tank finishes', () => {
    // 150 tanks make a formation 23 tiles wide; several slots sit behind rock.
    const w = quiet(160);
    const units = mine(w, 150);
    const route = [T(20), T(50), T(60), T(20), T(100), T(60), T(60), T(100)];
    w.applyCommand({ kind: CMD_WAYPOINTS, units, points: route });
    let done = false;
    for (let t = 0; t < 6000 && !done; t++) {
      w.step();
      done = units.every((u) => w.order[u] === ORDER_IDLE);
    }
    expect(done).toBe(true);
  });

  it('follows waypoints and loops a patrol', () => {
    const w = quiet();
    const units = mine(w, 1);
    const u = units[0]!;
    const route = [T(40), T(80), T(50), T(80)];
    w.applyCommand({ kind: CMD_WAYPOINTS, units, points: route, loop: 1 });
    let visitedSecond = false;
    let backToFirst = false;
    for (let t = 0; t < 1200; t++) {
      w.step();
      const d1 = Math.hypot(w.x[u]! / F.ONE - 40, w.y[u]! / F.ONE - 80);
      const d2 = Math.hypot(w.x[u]! / F.ONE - 50, w.y[u]! / F.ONE - 80);
      if (d2 < 1) visitedSecond = true;
      if (visitedSecond && d1 < 1) backToFirst = true;
    }
    expect(visitedSecond).toBe(true);
    expect(backToFirst).toBe(true);
    expect(w.order[u]).not.toBe(ORDER_IDLE); // a patrol never ends
  });

  it('attacks an enemy until it is destroyed', () => {
    const w = new World(3, 60, 'play');
    const units = mine(w, 10);
    const enemy = 1;
    w.applyCommand({ kind: CMD_ATTACK, units, target: enemy });
    expect(w.order[units[0]!]).toBe(ORDER_ATTACK);
    let killed = false;
    for (let t = 0; t < 1500 && !killed; t++) {
      w.step();
      killed = !w.alive[enemy];
    }
    expect(killed).toBe(true);
  });

  it('escorts a friendly unit when told to attack it', () => {
    const w = quiet();
    const [leader, ...escort] = mine(w, 4);
    w.applyCommand({ kind: CMD_ATTACK, units: escort, target: leader! });
    for (const u of escort) expect(w.order[u]).toBe(ORDER_GUARD);
    w.applyCommand({ kind: CMD_MOVE, units: [leader!], x: T(60), y: T(100) });
    steps(w, 500);
    const [lx, ly] = [w.x[leader!]! / F.ONE, w.y[leader!]! / F.ONE];
    const [cx, cy] = centre(w, escort);
    expect(Math.hypot(cx - lx, cy - ly)).toBeLessThan(6);
  });

  it('guards a spot and comes back to it', () => {
    const w = quiet();
    const units = mine(w, 3);
    w.applyCommand({ kind: CMD_MOVE, units, x: T(30), y: T(100), thenGuard: 1 });
    steps(w, 400);
    for (const u of units) expect(w.order[u]).toBe(ORDER_GUARD);
    w.applyCommand({ kind: CMD_GUARD, units });
    for (const u of units) expect(w.order[u]).toBe(ORDER_GUARD);
  });

  it('force move drives without firing', () => {
    const w = new World(4, 200, 'play');
    const units = mine(w, 20);
    w.applyCommand({ kind: CMD_MOVE, units, x: T(100), y: T(20), mode: MOVE_FORCE });
    let fired = 0;
    for (let t = 0; t < 200; t++) {
      w.step();
      for (let e = 0; e < w.eventCount; e++) {
        const ev = e * EVENT_STRIDE;
        if (w.events[ev] === EV_FIRED && units.includes(w.events[ev + 1]!) && w.order[w.events[ev + 1]!] === ORDER_FORCE_MOVE) fired++;
      }
    }
    expect(fired).toBe(0);
  });

  it('force fire hits the ground spot, even its own side', () => {
    const w = quiet();
    const [shooter, victim] = mine(w, 2);
    w.applyCommand({ kind: CMD_MOVE, units: [victim!], x: T(20), y: T(100) });
    steps(w, 300);
    const hpBefore = w.hp[victim!]!;
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: [shooter!], x: w.x[victim!]!, y: w.y[victim!]! });
    steps(w, 200);
    expect(w.hp[victim!]!).toBeLessThan(hpBefore);
  });

  it('reports when a player unit is hit', () => {
    const w = new World(5, 300, 'play');
    let alerts = 0;
    for (let t = 0; t < 1500; t++) {
      w.step();
      for (let e = 0; e < w.eventCount; e++) if (w.events[e * EVENT_STRIDE] === EV_ATTACKED) alerts++;
    }
    expect(alerts).toBeGreaterThan(0);
  });

  it('ignores orders for enemy, dead or unknown units', () => {
    const w = quiet();
    const before = w.checksum();
    w.applyCommand({ kind: CMD_MOVE, units: [1, 3, 9999, -1, 2.5], x: T(50), y: T(50) });
    expect(w.order[1]).toBe(ORDER_AI);
    expect(w.checksum()).toBe(before);
  });
});

describe('commands replay exactly', () => {
  /** A scripted session: orders at fixed updates, as the worker would apply them. */
  function session(): { world: World; log: LoggedCommand[] } {
    const w = new World(20261221, 300, 'play');
    const units = mine(w, 150);
    const script: [number, Command][] = [
      [10, { kind: CMD_MOVE, units: units.slice(0, 40), x: T(64), y: T(40), mode: MOVE_ATTACK }],
      [40, { kind: CMD_WAYPOINTS, units: units.slice(40, 60), points: [T(30), T(60), T(50), T(70)], loop: 1 }],
      [90, { kind: CMD_SCATTER, units: units.slice(60, 80) }],
      [120, { kind: CMD_ATTACK, units: units.slice(80, 100), target: 1 }],
      [200, { kind: CMD_GUARD, units: units.slice(100, 120) }],
      [260, { kind: CMD_FORCE_FIRE, units: units.slice(120, 125), x: T(40), y: T(90) }],
      [300, { kind: CMD_STOP, units: units.slice(0, 20) }],
    ];
    for (let t = 0; t < 900; t++) {
      for (const [at, cmd] of script) if (at === w.tick) w.applyCommand(cmd);
      w.step();
    }
    return { world: w, log: w.commandLog };
  }

  it('gives the same checksum for the same seed and orders', () => {
    expect(session().world.checksum()).toBe(session().world.checksum());
  });

  it('replays a recorded command log to the same result', () => {
    const { world, log } = session();
    const replay = new World(20261221, 300, 'play');
    // Round-trip through JSON, as a saved replay would.
    const saved = JSON.parse(JSON.stringify(log)) as LoggedCommand[];
    for (let t = 0; t < 900; t++) {
      for (const entry of saved) if (entry.tick === replay.tick) replay.applyCommand(entry.command);
      replay.step();
    }
    expect(replay.checksum()).toBe(world.checksum());
  });

  it('matches the recorded play-mode result', () => {
    expect(session().world.checksum()).toMatchInlineSnapshot(`4077428728`);
  });

  it('updates 500 tanks under orders well inside the budget', () => {
    const w = new World(8, 500, 'play');
    const units = mine(w, 250);
    w.applyCommand({ kind: CMD_MOVE, units, x: T(70), y: T(50), mode: MOVE_ATTACK });
    steps(w, 200);
    const times: number[] = [];
    for (let t = 0; t < 300; t++) {
      const s = performance.now();
      w.step();
      times.push(performance.now() - s);
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length * 0.99)]!).toBeLessThan(8);
  });
});
