import { describe, expect, it } from 'vitest';
import { Controls, type ControlsHost, type Placement, type Spot, type TechHere } from '../../src/ui/controls';
import { BUILDINGS } from '../../src/sim/catalog';
import { PLACE_OK, PLACE_TOO_FAR } from '../../src/sim/placement';
import {
  CMD_ABILITY,
  CMD_ATTACK,
  CMD_BOARD,
  CMD_BUILD,
  CMD_BUILD_WALL,
  CMD_RALLY,
  CMD_FORCE_FIRE,
  CMD_GARRISON,
  CMD_GET_OUT,
  CMD_HARVEST,
  CMD_GUARD,
  CMD_MEND,
  CMD_MOVE,
  CMD_SCATTER,
  CMD_STOP,
  CMD_UNLOAD,
  CMD_WAYPOINTS,
  MOVE_ATTACK,
  MOVE_FORCE,
  MOVE_NORMAL,
  type Command,
} from '../../src/sim/commands';

/**
 * A fake screen: unit u stands at screen (100 + 50u, 100); the ground spot under
 * screen (x, y) is (x * 10, y * 10) sub-tiles. Units 0..4 are ours, 10 and 11 enemies.
 * Units 0..2 are on screen.
 */
function setup() {
  const sent: Command[] = [];
  const said: string[] = [];
  const looked: Spot[] = [];
  const markers: string[] = [];
  const alive = new Set([0, 1, 2, 3, 4, 10, 11]);
  const mine = (u: number) => u < 10;
  const screenOf = (u: number) => ({ x: 100 + 50 * u, y: 100 });
  const host: ControlsHost = {
    pick(sx, sy) {
      for (const u of alive) {
        const p = screenOf(u);
        if (Math.hypot(p.x - sx, p.y - sy) < 20) return u;
      }
      return -1;
    },
    ground: (sx, sy) => ({ x: Math.round(sx * 10), y: Math.round(sy * 10) }),
    isMine: mine,
    isAlive: (u) => alive.has(u),
    typeOf: (u) => (u === 2 ? 1 : 0),
    mineInRect(x0, y0, x1, y1) {
      return [...alive].filter((u) => {
        const p = screenOf(u);
        return mine(u) && p.x >= Math.min(x0, x1) && p.x <= Math.max(x0, x1) && p.y >= Math.min(y0, y1) && p.y <= Math.max(y0, y1);
      });
    },
    mineOnScreen: () => [0, 1, 2].filter((u) => alive.has(u)),
    allMine: () => [...alive].filter(mine).sort((a, b) => a - b),
    unitSpot: (u) => ({ x: u * 1000, y: 500 }),
    home: () => ({ x: 20000, y: 100000 }),
    lookAt: (s) => looked.push(s),
    send: (c) => sent.push(c),
    marker: (_s, kind) => markers.push(kind),
    say: (t) => said.push(t),
    sound: () => {},
  };
  const c = new Controls(host);
  const at = (u: number) => screenOf(u);
  const tap = (x: number, y: number) => c.gesture({ kind: 'tap', x, y });
  const tapUnit = (u: number) => tap(at(u).x, at(u).y);
  return { c, host, sent, said, looked, markers, alive, tap, tapUnit, at };
}

describe('selecting', () => {
  it('selects every unit asked for, with no upper limit', () => {
    const s = setup();
    s.c.button('allOnScreen', 0);
    s.c.button('allOnScreen', 100); // twice: the whole map, 5 units
    expect(s.c.selection).toEqual([0, 1, 2, 3, 4]);
    expect(s.said).toEqual([]);
  });

  it('tapping your unit selects only it; tapping ground with nothing selected does nothing', () => {
    const s = setup();
    s.tap(600, 600);
    expect(s.sent).toEqual([]);
    s.tapUnit(1);
    expect(s.c.selection).toEqual([1]);
    s.tapUnit(3);
    expect(s.c.selection).toEqual([3]);
  });

  it('tapping an enemy with nothing selected gives no order', () => {
    const s = setup();
    s.tapUnit(10);
    expect(s.sent).toEqual([]);
    expect(s.c.selection).toEqual([]);
  });

  it('a box selects only your units inside it', () => {
    const s = setup();
    s.c.gesture({ kind: 'boxEnd', x0: 120, y0: 50, x1: 230, y1: 150 });
    expect(s.c.selection).toEqual([1, 2]);
    s.c.gesture({ kind: 'boxEnd', x0: 0, y0: 50, x1: 1000, y1: 150 });
    expect(s.c.selection).toEqual([0, 1, 2, 3, 4]);
  });

  it('double-tapping a unit selects all of its type on screen', () => {
    const s = setup();
    s.tapUnit(0);
    s.c.gesture({ kind: 'doubleTap', ...s.at(0) });
    expect(s.c.selection).toEqual([0, 1]); // 2 is another type, 3 and 4 are off screen
  });

  it('dead units drop out of the selection', () => {
    const s = setup();
    s.c.select([0, 1]);
    s.alive.delete(1);
    s.c.prune();
    expect(s.c.selection).toEqual([0]);
  });
});

describe('orders by tapping', () => {
  it('tapping ground moves the selection there', () => {
    const s = setup();
    s.c.select([0, 1]);
    s.tap(500, 400);
    expect(s.sent).toEqual([{ kind: CMD_MOVE, units: [0, 1], x: 5000, y: 4000, mode: MOVE_NORMAL }]);
    expect(s.markers).toEqual(['move']);
  });

  it('tapping an enemy attacks it', () => {
    const s = setup();
    s.c.select([0]);
    s.tapUnit(11);
    expect(s.sent).toEqual([{ kind: CMD_ATTACK, units: [0], target: 11 }]);
  });
});

describe('hold and cancel', () => {
  it('hold deselects', () => {
    const s = setup();
    s.c.select([0, 1]);
    s.c.gesture({ kind: 'hold', x: 600, y: 600 });
    expect(s.c.selection).toEqual([]);
  });

  it('hold cancels a waiting command first, keeping the selection', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('attackMove', 0);
    s.c.gesture({ kind: 'hold', x: 600, y: 600 });
    expect(s.c.mode).toBeNull();
    expect(s.c.selection).toEqual([0]);
  });

  it('hold-tap on a selected unit takes just that unit out', () => {
    const s = setup();
    s.c.select([0, 1, 2]);
    s.c.gesture({ kind: 'holdTap', ...s.at(1) });
    expect(s.c.selection).toEqual([0, 2]);
  });

  it('hold-tap elsewhere and the right mouse button cancel like a hold', () => {
    const s = setup();
    s.c.select([0, 1]);
    s.c.gesture({ kind: 'cancel', x: 700, y: 700 });
    expect(s.c.selection).toEqual([]);
    expect(s.sent).toEqual([]);
  });
});

describe('command bar', () => {
  it('commands need a selection first', () => {
    const s = setup();
    s.c.button('stop', 0);
    s.c.button('attackMove', 0);
    expect(s.sent).toEqual([]);
    expect(s.c.mode).toBeNull();
    expect(s.said).toEqual(['Select units first', 'Select units first']);
  });

  it('Guard, Stop and Scatter act at once', () => {
    const s = setup();
    s.c.select([0, 1]);
    s.c.button('guard', 0);
    s.c.button('stop', 1000);
    s.c.button('scatter', 2000);
    expect(s.sent.map((c) => c.kind)).toEqual([CMD_GUARD, CMD_STOP, CMD_SCATTER]);
  });

  it('next-tap commands apply once, then switch off', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('attackMove', 0);
    expect(s.c.mode).toBe('attackMove');
    s.tap(500, 400);
    expect(s.sent[0]).toMatchObject({ kind: CMD_MOVE, mode: MOVE_ATTACK });
    expect(s.c.mode).toBeNull();
    s.tap(600, 400);
    expect(s.sent[1]).toMatchObject({ kind: CMD_MOVE, mode: MOVE_NORMAL });
  });

  it('tapping a lit button switches it off', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('forceMove', 0);
    s.c.button('forceMove', 1000);
    expect(s.c.mode).toBeNull();
  });

  it('force move goes to the spot even when tapping a unit', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('forceMove', 0);
    s.tapUnit(10);
    expect(s.sent[0]).toMatchObject({ kind: CMD_MOVE, mode: MOVE_FORCE, x: 6000, y: 1000 });
  });

  it('force fire hits the spot, or the unit tapped, whoever owns it', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('forceFire', 0);
    s.tap(500, 400);
    s.c.button('forceFire', 1000);
    s.tapUnit(2);
    expect(s.sent).toEqual([
      { kind: CMD_FORCE_FIRE, units: [0], x: 5000, y: 4000 },
      { kind: CMD_FORCE_FIRE, units: [0], x: 2000, y: 500 },
    ]);
  });

  it('attack move on an enemy attacks it', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('attackMove', 0);
    s.tapUnit(10);
    expect(s.sent[0]).toEqual({ kind: CMD_ATTACK, units: [0], target: 10 });
  });

  it('move and guard guards a spot, or escorts a friendly unit', () => {
    const s = setup();
    s.c.select([0, 1]);
    s.c.button('moveGuard', 0);
    s.tap(500, 400);
    s.c.button('moveGuard', 1000);
    s.tapUnit(3);
    expect(s.sent).toEqual([
      { kind: CMD_MOVE, units: [0, 1], x: 5000, y: 4000, mode: MOVE_NORMAL, thenGuard: 1 },
      { kind: CMD_ATTACK, units: [0, 1], target: 3 },
    ]);
  });

  it('queue moves: taps add stops, the button sends them in order', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('queue', 0);
    s.tap(400, 400);
    s.tap(800, 400);
    s.tap(800, 700);
    expect(s.sent).toEqual([]);
    expect(s.c.queue.length).toBe(3);
    s.c.button('queue', 5000);
    expect(s.sent).toEqual([
      { kind: CMD_WAYPOINTS, units: [0], points: [4000, 4000, 8000, 4000, 8000, 7000], mode: MOVE_NORMAL, loop: 0 },
    ]);
    expect(s.c.mode).toBeNull();
  });

  it('queue moves: tapping the first stop again makes a patrol loop', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('queue', 0);
    s.tap(400, 400);
    s.tap(800, 400);
    s.tap(405, 402); // near the first stop
    expect(s.sent).toEqual([{ kind: CMD_WAYPOINTS, units: [0], points: [4000, 4000, 8000, 4000], mode: MOVE_NORMAL, loop: 1 }]);
    expect(s.said).toContain('Patrol set');
  });

  it('same type: on screen, then the whole map when pressed twice', () => {
    const s = setup();
    s.c.select([0]);
    s.c.button('sameType', 0);
    expect(s.c.selection).toEqual([0, 1]);
    s.c.button('sameType', 200);
    expect(s.c.selection).toEqual([0, 1, 3, 4]);
  });

  it('all on screen, then the whole map when pressed twice', () => {
    const s = setup();
    s.c.button('allOnScreen', 0);
    expect(s.c.selection).toEqual([0, 1, 2]);
    s.c.button('allOnScreen', 300);
    expect(s.c.selection).toEqual([0, 1, 2, 3, 4]);
    s.c.button('allOnScreen', 2000); // too slow: a fresh single press
    expect(s.c.selection).toEqual([0, 1, 2]);
  });

  it('next unit steps through your units and looks at each', () => {
    const s = setup();
    s.c.button('nextUnit', 0);
    s.c.button('nextUnit', 1000);
    expect(s.c.selection).toEqual([1]);
    expect(s.looked).toEqual([
      { x: 0, y: 500 },
      { x: 1000, y: 500 },
    ]);
  });

  it('home looks at the base; last alert looks where you were hit', () => {
    const s = setup();
    s.c.button('home', 0);
    s.c.button('lastAlert', 0);
    expect(s.said).toContain('No alerts yet');
    s.c.attacked({ x: 7, y: 8 }, 0);
    s.c.button('lastAlert', 10);
    expect(s.looked).toEqual([
      { x: 20000, y: 100000 },
      { x: 7, y: 8 },
    ]);
  });

  it('alert messages are limited to one every 10 seconds', () => {
    const s = setup();
    s.c.attacked({ x: 1, y: 1 }, 0);
    s.c.attacked({ x: 2, y: 2 }, 5000);
    s.c.attacked({ x: 3, y: 3 }, 10_000);
    expect(s.said.filter((t) => t.includes('attack')).length).toBe(2);
    expect(s.c.lastAlert).toEqual({ x: 3, y: 3 });
  });
});

describe('groups', () => {
  it('hold assigns, tap selects, and the group shows as selected', () => {
    const s = setup();
    s.c.select([1, 3]);
    s.c.assignGroup(0);
    s.c.select([]);
    expect(s.c.groupSelected(0)).toBe(false);
    s.c.selectGroup(0);
    expect(s.c.selection).toEqual([1, 3]);
    expect(s.c.groupSelected(0)).toBe(true);
    s.tapUnit(1);
    expect(s.c.groupSelected(0)).toBe(false);
  });

  it('double tap jumps to the middle of the group', () => {
    const s = setup();
    s.c.select([1, 3]);
    s.c.assignGroup(4);
    s.c.jumpToGroup(4);
    expect(s.looked).toEqual([{ x: 2000, y: 500 }]);
  });

  it('a member that dies leaves the group and is not back when it respawns', () => {
    const s = setup();
    s.c.select([1, 3]);
    s.c.assignGroup(2);
    s.alive.delete(3);
    s.c.prune();
    expect(s.c.groupSize(2)).toBe(1);
    s.alive.add(3); // the same unit number comes back as a fresh tank
    s.c.prune();
    expect(s.c.groupSize(2)).toBe(1);
    s.c.selectGroup(2);
    expect(s.c.selection).toEqual([1]);
  });
});

describe('placing buildings (match mode)', () => {
  /** setup() with the match-only host hooks: unit 4 is a harvester. */
  function matchSetup() {
    const s = setup();
    const ghosts: (Placement | null)[] = [];
    let allowed = true;
    const host = (s.c as unknown as { host: ControlsHost }).host;
    host.roleOf = (u) => (u === 4 ? 'harvester' : 'tank');
    host.canPlace = () => (allowed ? PLACE_OK : PLACE_TOO_FAR);
    host.showGhost = (g) => ghosts.push(g);
    host.fieldAt = (spot) => (spot.x >= 9500 && spot.x <= 9700 ? 2 : -1);
    return { ...s, ghosts, block: () => (allowed = false), allow: () => (allowed = true) };
  }
  const power = BUILDINGS.findIndex((b) => b.id === 'generatorYard');

  it('a tap or a drag moves the building, snapped to whole tiles and centred on the finger', () => {
    const s = matchSetup();
    s.c.startPlacing(power, { x: 20 * 1024, y: 30 * 1024 });
    expect(s.c.placement).toEqual({ type: power, tx: 19, ty: 29, ok: true });
    s.tap(500, 400); // ground (5000, 4000): tile 4.9, 3.9
    expect(s.c.placement).toMatchObject({ tx: 4, ty: 3 });
    s.c.gesture({ kind: 'boxMove', x0: 500, y0: 400, x1: 1000, y1: 800 });
    expect(s.c.placement).toMatchObject({ tx: 9, ty: 7 });
    // Taps while placing never select or order.
    s.tapUnit(1);
    expect(s.c.selection).toEqual([]);
    expect(s.sent).toEqual([]);
    expect(s.ghosts.at(-1)).toMatchObject({ type: power, ok: true });
  });

  it('Place needs no units, keeps the selection, and ends placing', () => {
    const s = matchSetup();
    s.c.select([1, 3]);
    s.c.startPlacing(power, { x: 20 * 1024, y: 30 * 1024 });
    expect(s.c.confirmPlacement()).toBe(true);
    expect(s.sent.at(-1)).toEqual({ kind: CMD_BUILD, units: [], building: power, x: 19, y: 29 });
    expect(s.c.placement).toBeNull();
    expect(s.ghosts.at(-1)).toBeNull();
    expect(s.c.selection).toEqual([1, 3]);
  });

  it('a spot that does not fit turns red and Place explains why instead of sending', () => {
    const s = matchSetup();
    s.block();
    s.c.startPlacing(power, { x: 20 * 1024, y: 30 * 1024 });
    expect(s.c.placement?.ok).toBe(false);
    expect(s.c.confirmPlacement()).toBe(false);
    expect(s.sent).toEqual([]);
    expect(s.said.at(-1)).toBe('Too far from your base');
    expect(s.c.placement).not.toBeNull();
    s.allow();
    s.c.refreshPlacement();
    expect(s.c.placement?.ok).toBe(true);
  });

  it('hold cancels placing without touching the selection', () => {
    const s = matchSetup();
    s.c.select([3]);
    s.c.startPlacing(power, { x: 20 * 1024, y: 30 * 1024 });
    s.c.gesture({ kind: 'hold', x: 300, y: 300 });
    expect(s.c.placement).toBeNull();
    expect(s.c.selection).toEqual([3]);
    expect(s.sent).toEqual([]);
  });

  it('harvesters tapped onto a field work it', () => {
    const s = matchSetup();
    s.c.select([1, 4]);
    s.tap(960, 400); // ground x 9600: field 2
    expect(s.sent.at(-2)).toEqual({ kind: CMD_HARVEST, units: [4], target: 2 });
    expect(s.sent.at(-1)).toMatchObject({ kind: CMD_MOVE, units: [1] });
  });
});

describe('placing starts where the building fits', () => {
  it('moves the first spot outward from the middle until it fits', () => {
    const s = setup();
    const host = (s.c as unknown as { host: ControlsHost }).host;
    // Only tiles with x >= 23 fit.
    host.canPlace = (_t, tx) => (tx >= 23 ? PLACE_OK : PLACE_TOO_FAR);
    const power = BUILDINGS.findIndex((b) => b.id === 'generatorYard');
    s.c.startPlacing(power, { x: 20 * 1024, y: 30 * 1024 });
    expect(s.c.placement).toMatchObject({ tx: 23, ok: true });
  });
});

describe('buildings, rally points and walls (match mode)', () => {
  /** Ground x 2000..2400 is the player's barracks (building 5); x 3000..3400 its power plant (building 6). */
  function baseSetup() {
    const s = setup();
    const host = (s.c as unknown as { host: ControlsHost }).host;
    host.roleOf = () => 'tank';
    host.canPlace = (_t, tx) => (tx <= 12 ? PLACE_OK : PLACE_TOO_FAR);
    host.buildingAt = (spot) => (spot.x >= 2000 && spot.x <= 2400 ? 5 : spot.x >= 3000 && spot.x <= 3400 ? 6 : -1);
    host.trains = (id) => id === 5;
    return s;
  }
  const wall = BUILDINGS.findIndex((b) => b.id === 'concreteWall');

  it('tapping your building selects it instead of the units; tapping a unit goes back to units', () => {
    const s = baseSetup();
    s.c.select([1]);
    s.tap(220, 100);
    expect(s.c.selectedBuilding).toBe(5);
    expect(s.c.selection).toEqual([]);
    expect(s.sent).toEqual([]);
    s.tapUnit(1);
    expect(s.c.selection).toEqual([1]);
    expect(s.c.selectedBuilding).toBe(-1);
  });

  it('vehicles tapped onto a repair building go there; soldiers alone just select it', () => {
    const s = baseSetup();
    const host = (s.c as unknown as { host: ControlsHost }).host;
    host.repairs = (id) => id === 6;
    host.vehicle = (u) => u === 1;
    s.c.select([1, 2]);
    s.tap(320, 100);
    expect(s.sent.at(-1)).toMatchObject({ units: [1], x: 3200, y: 1000 });
    expect(s.c.selectedBuilding).toBe(-1);
    s.c.select([2]);
    s.tap(320, 100);
    expect(s.sent.length).toBe(1);
    expect(s.c.selectedBuilding).toBe(6);
  });

  it('with a barracks selected, tapping the ground sets its rally point', () => {
    const s = baseSetup();
    s.tap(220, 100);
    s.tap(800, 600);
    expect(s.sent.at(-1)).toEqual({ kind: CMD_RALLY, units: [], target: 5, x: 8000, y: 6000 });
    expect(s.c.selectedBuilding).toBe(5);
  });

  it('a building with no units to train lets go when the ground is tapped; hold also lets go', () => {
    const s = baseSetup();
    s.tap(320, 100);
    expect(s.c.selectedBuilding).toBe(6);
    s.tap(800, 600);
    expect(s.c.selectedBuilding).toBe(-1);
    expect(s.sent).toEqual([]);
    s.tap(220, 100);
    s.c.gesture({ kind: 'hold', x: 10, y: 10 });
    expect(s.c.selectedBuilding).toBe(-1);
  });

  it('a wall is drawn by dragging: one segment per tile along the longer direction, red ones left out', () => {
    const s = baseSetup();
    s.c.select([3]);
    s.c.startPlacing(wall, { x: 5 * 1024, y: 5 * 1024 });
    expect(s.c.placement).toMatchObject({ wall: true, tx: 5, ty: 5, cells: [5, 5], ok: true });
    // From tile (6, 4) to tile (16, 6): along x, 11 tiles; tiles past x 12 do not fit.
    s.c.gesture({ kind: 'boxMove', x0: 6 * 102.4 + 10, y0: 4 * 102.4 + 10, x1: 16 * 102.4 + 10, y1: 6 * 102.4 + 10 });
    const p = s.c.placement!;
    expect([p.tx, p.ty, p.tx2, p.ty2]).toEqual([6, 4, 16, 4]);
    expect(p.fits).toEqual([true, true, true, true, true, true, true, false, false, false, false]);
    expect(p.ok).toBe(true);
    expect(s.c.confirmPlacement()).toBe(true);
    expect(s.sent.at(-1)).toEqual({ kind: CMD_BUILD_WALL, units: [], building: wall, x: 6, y: 4, x2: 16, y2: 4 });
  });

  it('a wall with no segment that fits is not sent', () => {
    const s = baseSetup();
    s.c.startPlacing(wall, { x: 30 * 1024, y: 5 * 1024 });
    s.c.gesture({ kind: 'boxMove', x0: 3000, y0: 500, x1: 3500, y1: 500 });
    expect(s.c.placement?.ok).toBe(false);
    expect(s.c.confirmPlacement()).toBe(false);
    expect(s.sent).toEqual([]);
  });
});

describe('enemy walls', () => {
  it('tapping one gives no order but says to use Force fire; Force fire there works', () => {
    const s = setup();
    (s.c as unknown as { host: ControlsHost }).host.enemyWallAt = () => true;
    s.c.select([1]);
    s.tap(600, 600);
    expect(s.sent).toEqual([]);
    expect(s.said.at(-1)).toBe('To break a wall, use Force fire');
    s.c.button('forceFire', 0);
    s.tap(600, 600);
    expect(s.sent.at(-1)).toMatchObject({ kind: CMD_FORCE_FIRE, units: [1] });
  });
});

describe('the Ability button', () => {
  /** Units 0 and 1 are Hardhats, 2 a Demolition Crew, 3 a mech, 4 has none. Building 7 is a Pillbox at y >= 6000. */
  function abilities() {
    const s = setup();
    const dug = new Set<number>();
    const waits = new Map<number, number>();
    const box = { inside: 0, room: 2 };
    s.host.abilityOf = (u) => (['digIn', 'digIn', 'charge', 'overdrive', ''] as const)[u] ?? '';
    s.host.abilityWait = (u) => waits.get(u) ?? 0;
    s.host.dugIn = (u) => dug.has(u);
    s.host.soldier = (u) => u < 2;
    s.host.garrison = (b) => (b === 7 ? { ...box } : null);
    s.host.buildingAt = (p) => (p.y >= 6000 ? 7 : -1);
    return { ...s, dug, waits, box };
  }

  it('is named after what it does, and sends only the units that have it', () => {
    const s = abilities();
    expect(s.c.ability()).toBeNull();
    s.c.button('ability', 0);
    expect(s.said).toEqual(['Select units first']);
    s.c.select([4]);
    expect(s.c.ability()).toBeNull();
    s.c.select([0, 1, 4]);
    expect(s.c.ability()).toEqual({ label: 'Dig in', ready: true, wait: 0 });
    s.c.button('ability', 1000);
    expect(s.sent).toEqual([{ kind: CMD_ABILITY, units: [0, 1] }]);
    s.dug.add(0).add(1);
    expect(s.c.ability()!.label).toBe('Get up');
    s.c.select([2]);
    expect(s.c.ability()!.label).toBe('Charge');
    s.c.select([3]);
    expect(s.c.ability()!.label).toBe('Overdrive');
    s.c.select([2, 3]);
    expect(s.c.ability()!.label).toBe('Ability');
  });

  it('waits until one unit is ready, and says why nothing happens', () => {
    const s = abilities();
    s.c.select([0, 1]);
    s.waits.set(0, 30).set(1, 12);
    expect(s.c.ability()).toEqual({ label: 'Dig in', ready: false, wait: 12 });
    s.c.button('ability', 0);
    s.c.select([2]);
    s.waits.set(2, -1);
    s.c.button('ability', 1000);
    expect(s.sent).toEqual([]);
    expect(s.said).toEqual(['Not ready yet', 'No enemy building near enough']);
  });

  it('waits for a tap on the ground when it needs a spot', () => {
    const s = abilities();
    s.host.abilityOf = (u) => (['burrow', 'leap', 'digIn', '', ''] as const)[u] ?? '';
    s.c.select([1, 4]);
    expect(s.c.ability()!.label).toBe('Leap');
    s.c.button('ability', 0);
    expect(s.c.mode).toBe('ability');
    expect(s.sent).toEqual([]);
    s.c.button('ability', 1000); // pressed again: never mind
    expect(s.c.mode).toBeNull();
    s.c.button('ability', 2000);
    s.tap(300, 200);
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ kind: CMD_ABILITY, units: [1] });
    expect(s.sent[0]!.x).toBeGreaterThan(0);
    expect(s.c.mode).toBeNull();
  });

  it('soldiers tapped onto a Pillbox go in while there is room; Ability lets them out', () => {
    const s = abilities();
    s.c.select([0, 1, 3]);
    s.tap(100, 700);
    expect(s.sent).toEqual([{ kind: CMD_GARRISON, units: [0, 1], target: 7 }]);
    s.box.inside = 2;
    s.tap(100, 700); // full: it is selected instead
    expect(s.sent).toHaveLength(1);
    expect(s.c.selectedBuilding).toBe(7);
    expect(s.c.ability()).toEqual({ label: 'Unload', ready: true, wait: 0 });
    s.c.button('ability', 0);
    expect(s.sent[1]).toEqual({ kind: CMD_UNLOAD, units: [], target: 7 });
    s.box.inside = 0;
    expect(s.c.ability()!.ready).toBe(false);
  });
});

describe('Fume Carriers', () => {
  /** Units 0 to 2 are soldiers, 3 a tank, 4 a carrier. */
  function carriers() {
    const s = setup();
    const car = { inside: 0, room: 5, vehicles: 0 };
    s.host.carrier = (u) => (u === 4 ? { ...car } : null);
    s.host.rider = (u) => u < 3;
    s.host.pick = () => 4;
    return { ...s, car };
  }

  it('soldiers tapped onto one climb in, and stay selected until they are inside', () => {
    const s = carriers();
    s.c.select([0, 1, 3]);
    s.tap(500, 500);
    expect(s.sent.at(-1)).toMatchObject({ kind: CMD_BOARD, units: [0, 1], target: 4 });
    expect(s.c.selection).toEqual([0, 1, 3]);
  });

  it('a full one says so and is selected; without soldiers a tap selects it as usual', () => {
    const s = carriers();
    s.car.inside = 5;
    s.c.select([0]);
    s.tap(500, 500);
    expect(s.sent).toEqual([]);
    expect(s.said.at(-1)).toBe('Full: 5 soldiers inside');
    expect(s.c.selection).toEqual([4]);
    s.c.select([3]);
    s.tap(500, 500);
    expect(s.c.selection).toEqual([4]);
  });

  it('Unload lets the soldiers out of the selected carriers that have any', () => {
    const s = carriers();
    s.c.select([3, 4]);
    expect(s.c.loaded()).toEqual([]);
    s.c.getOut();
    expect(s.sent).toEqual([]);
    s.car.inside = 2;
    expect(s.c.loaded()).toEqual([4]);
    s.c.getOut();
    expect(s.sent.at(-1)).toMatchObject({ kind: CMD_GET_OUT, units: [4] });
  });

  it('the Ability button says what Stim Runners and Fume Carriers do', () => {
    const s = carriers();
    s.host.abilityOf = (u) => (u === 4 ? 'gasTrail' : u === 0 ? 'stim' : '');
    s.c.select([4]);
    expect(s.c.ability()).toEqual({ label: 'Gas trail', ready: true, wait: 0 });
    s.c.select([0]);
    expect(s.c.ability()).toEqual({ label: 'Stim', ready: true, wait: 0 });
  });
});

describe('Capstones', () => {
  const trebuchet = BUILDINGS.findIndex((b) => b.id === 'grandTrebuchet');
  function capstone(wait: number | null) {
    const s = setup();
    const state = { wait };
    const ghosts: (Placement | null)[] = [];
    s.host.buildingAt = () => -1;
    s.host.strikeWait = (id) => (id === 7 ? state.wait : null);
    s.host.strikeCorner = (_type, spot) => [Math.floor(spot.x / 1024) - 1, Math.floor(spot.y / 1024) - 1];
    s.host.aimStrike = (id) => s.c.startStrike(id, trebuchet, { x: 20 * 1024, y: 30 * 1024 });
    s.host.showGhost = (g) => ghosts.push(g);
    return { ...s, state, ghosts };
  }

  it('Ability on the building shows the time left, and aims when it is ready', () => {
    const s = capstone(300);
    s.c.selectBuilding(7);
    expect(s.c.ability()).toEqual({ label: 'Strike', ready: false, wait: 300 });
    s.c.button('ability', 0);
    expect(s.c.placement).toBeNull();
    s.state.wait = 0;
    s.c.button('ability', 0);
    expect(s.c.placement).toMatchObject({ strike: 7, type: trebuchet, tx: 19, ty: 29 });
  });

  it('a tap moves the square and Strike sends it to its middle', () => {
    const s = capstone(0);
    s.host.aimStrike!(7);
    s.tap(1024, 512); // tile 10, 5
    expect(s.c.placement).toMatchObject({ tx: 9, ty: 4 });
    expect(s.sent).toEqual([]);
    expect(s.c.confirmPlacement()).toBe(true);
    expect(s.sent).toEqual([{ kind: CMD_ABILITY, units: [], target: 7, x: 10.5 * 1024, y: 5.5 * 1024 }]);
    expect(s.c.placement).toBeNull();
    expect(s.ghosts.at(-1)).toBeNull();
  });

  it('aiming stops when the Capstone is gone', () => {
    const s = capstone(0);
    s.host.aimStrike!(7);
    s.c.refreshPlacement();
    expect(s.c.placement).not.toBeNull();
    s.state.wait = null;
    s.c.refreshPlacement();
    expect(s.c.placement).toBeNull();
    expect(s.sent).toEqual([]);
  });
});

describe('Engineers and tech buildings', () => {
  /** Units 0 and 1 are Engineers, 2 to 4 soldiers. A tech building (id 9) at y >= 8000, a damaged Pillbox (id 7) at 6000 <= y < 8000. */
  function yard(held: TechHere['held'] = 'nobody') {
    const s = setup();
    const tech: TechHere = { id: 9, held, name: 'Tech Hospital', use: 'heals your soldiers near it' };
    let damaged = true;
    s.host.engineer = (u) => u < 2;
    s.host.soldier = (u) => u < 5;
    s.host.techAt = (p) => (p.y >= 8000 ? { ...tech } : null);
    s.host.damagedAt = (p) => (damaged && p.y >= 6000 && p.y < 8000 ? 7 : -1);
    s.host.buildingAt = (p) => (p.y >= 8000 ? (tech.held === 'mine' ? 9 : -1) : p.y >= 6000 ? 7 : -1);
    s.host.enemyBuildingAt = (p) => (p.y >= 8000 && tech.held === 'foe' ? 9 : -1);
    s.host.garrison = (b) => (b === 7 ? { inside: 0, room: 12 } : b === 9 ? { inside: 1, room: 1 } : null);
    return { ...s, tech, whole: () => (damaged = false) };
  }

  it('Engineers go into a tech building nobody holds; others are told what it is and walk there', () => {
    const s = yard();
    s.tap(300, 850);
    expect(s.sent).toEqual([]);
    expect(s.said[0]).toBe('Tech Hospital: heals your soldiers near it. Send an Engineer in to occupy it');
    s.c.select([0, 1, 3]);
    s.tap(300, 850);
    expect(s.sent).toEqual([{ kind: CMD_GARRISON, units: [0, 1], target: 9 }]);
    s.c.select([3]);
    s.tap(300, 850);
    expect(s.sent[1]).toMatchObject({ kind: CMD_MOVE, units: [3] });
    expect(s.said).toHaveLength(2);
  });

  it("a foe's tech building is attacked, but not by Engineers alone; an ally's is walked to", () => {
    const s = yard('foe');
    s.c.select([0]);
    s.tap(300, 850);
    expect(s.sent).toEqual([]);
    expect(s.said[0]).toContain('Taken');
    s.c.select([0, 3]);
    s.tap(300, 850);
    expect(s.sent).toEqual([{ kind: CMD_ATTACK, units: [0, 3], building: 9 }]);
    s.tech.held = 'friend';
    s.tap(300, 850);
    expect(s.sent[1]).toMatchObject({ kind: CMD_MOVE, units: [0, 3] });
  });

  it('your own tech building is selected, and Ability calls the Engineer out', () => {
    const s = yard('mine');
    s.c.select([0]);
    s.tap(300, 850);
    expect(s.c.selectedBuilding).toBe(9);
    expect(s.said).toEqual([]);
    expect(s.c.ability()).toEqual({ label: 'Unload', ready: true, wait: 0 });
    s.c.button('ability', 0);
    expect(s.sent).toEqual([{ kind: CMD_UNLOAD, units: [], target: 9 }]);
  });

  it('Engineers repair a damaged building; soldiers with them still go inside, and a whole one is selected', () => {
    const s = yard();
    s.c.select([0, 1]);
    s.tap(300, 650);
    expect(s.sent).toEqual([{ kind: CMD_MEND, units: [0, 1], target: 7 }]);
    s.c.select([1, 3]);
    s.tap(300, 650);
    expect(s.sent.slice(1)).toEqual([{ kind: CMD_MEND, units: [1], target: 7 }, { kind: CMD_GARRISON, units: [3], target: 7 }]);
    s.whole();
    s.host.garrison = () => null;
    s.tap(300, 650);
    expect(s.c.selectedBuilding).toBe(7);
  });
});
