import computerData from '../../data/computer.json';
import type { Base } from './base';
import { BUILDINGS, COMBAT, FACTIONS, UNITS, canGarrison } from './catalog';
import { ORDER_ENTER, ORDER_GUARD, ORDER_IDLE } from './commands';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { B_DONE } from './placement';
import { STRIKE_STRIDE } from './strikes';
import type { Level } from './computer';

/**
 * What the computer player does with the units that need a plan of their own: EMP Vans,
 * Fume Carriers, Sky Cranes, Tunnel Boring Machines and garrisons, and how its army
 * attacks from the side, raids harvesters and gets out of gas and Capstone strikes.
 * Like the rest it remembers nothing: what a unit does next follows from where it is.
 */

/** How many of each supporting unit it keeps, for each level. */
const SUPPORT: readonly { type: number; counts: readonly number[] }[] = UNITS.flatMap((u) => {
  const counts = (computerData.support as Record<string, number[]>)[u.id];
  return counts ? [{ type: u.index, counts }] : [];
});

/** Support units look this far for something to use their ability on. */
const LOOK_TILES = 12;
/** An EMP pulse has to catch enemies worth so much Scrap. */
const PULSE_WORTH = 1000;
/** Gas has to reach soldiers worth so much, and a Fume Carrier starts its trail this near to them (tiles). */
const GAS_WORTH = 200;
const GAS_TILES = 4;
/** A Tunnel Boring Machine goes with this many soldiers. */
const LOAD = 6;
/** How far beside the enemy base a flank attack comes from. */
const FLANK_TILES = 34;
/** The least number of units that is worth two attacks at once. */
const FLANK_LEAST = 12;

/** The supporting unit of its faction it has too few of, or -1. `level` counts from 1. */
export function supportWanted(have: (type: number) => number, faction: number, level: number): number {
  for (const { type, counts } of SUPPORT) if (UNITS[type]!.faction === faction && have(type) < counts[level - 1]!) return type;
  return -1;
}

const isSoldier = (type: number): boolean => UNITS[type]!.look === 'infantry';

export function tactics(base: Base, p: number, level: Level, underAttack: boolean): void {
  const w = base.world;
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0) continue;
    const { ability } = UNITS[w.utype[i]!]!;
    if (ability === 'emp' || ability === 'gasTrail') dash(base, p, i);
    else if (ability === 'dropPillbox') bringPillbox(base, p, i);
    else if (ability === 'burrow') tunnel(base, p, i, underAttack);
    else if (ability === 'charge' && w.idleGun(i) && !atHome(base, p, i)) w.useAbility([i]);
  }
  if (level.garrison && !underAttack) man(base, p, level.garrison);
  if (level.dodge) dodge(base, p);
}

function atHome(base: Base, p: number, i: number): boolean {
  const w = base.world;
  return F.distance(w.x[i]!, w.y[i]!, base.aiGatherX[p]!, base.aiGatherY[p]!) <= COMBAT.opponent.gatherTiles * 2 * F.ONE;
}

/** The worth of what an EMP pulse (`emp`) or a trail of gas would hurt within `radius` of (x, y), and the middle of it. */
function prey(base: Base, p: number, x: Fixed, y: Fixed, radius: Fixed, emp: boolean): { worth: number; middle: [Fixed, Fixed] } {
  const w = base.world;
  let [worth, n, sx, sy] = [0, 0, 0, 0];
  const add = (tx: Fixed, ty: Fixed, cost: number): void => {
    if (F.distance(x, y, tx, ty) > radius) return;
    worth += cost;
    n++;
    sx += tx;
    sy += ty;
  };
  for (let j = 0; j < w.unitCount; j++) {
    if (!w.alive[j] || w.inside[j]! >= 0 || !w.foes(w.team[j]!, p) || !w.sees(p, w.x[j]!, w.y[j]!)) continue;
    const u = UNITS[w.utype[j]!]!;
    if (emp ? isSoldier(u.index) : !isSoldier(u.index) || FACTIONS[u.faction]!.masked > 0) continue;
    if (emp && w.off[j]! > w.tick) continue;
    add(w.x[j]!, w.y[j]!, u.cost);
  }
  if (emp) {
    base.buildings.forEach((b, id) => {
      if (b.state === B_DONE && w.foes(b.owner, p) && base.known(id, p) && BUILDINGS[b.type]!.role === 'defense') add(...base.middleOf(id), BUILDINGS[b.type]!.cost);
    });
  }
  return { worth, middle: n > 0 ? [Math.trunc(sx / n), Math.trunc(sy / n)] : [x, y] };
}

/** An EMP Van or Fume Carrier drives in among the enemies near it, does its work, and gets out again. */
function dash(base: Base, p: number, i: number): void {
  const w = base.world;
  const emp = UNITS[w.utype[i]!]!.ability === 'emp';
  const [x, y] = [w.x[i]!, w.y[i]!];
  if (w.cool[i]! > 0) {
    // Its work done, it comes home; a Fume Carrier once its trail has run out.
    if (w.drive[i]! === 0 && !atHome(base, p, i) && !w.onTheMove(i)) w.moveUnit(i, base.aiGatherX[p]!, base.aiGatherY[p]!);
    return;
  }
  const { worth, middle } = prey(base, p, x, y, LOOK_TILES * F.ONE, emp);
  if (worth >= (emp ? PULSE_WORTH : GAS_WORTH)) {
    // Once it has most of them round it, or is nearly destroyed; until then it drives on among them.
    const here = prey(base, p, x, y, emp ? COMBAT.emp.radius : GAS_TILES * F.ONE, emp).worth;
    if (here * 3 >= worth * 2 || (here > 0 && w.hp[i]! * 2 < w.maxHp(i))) w.useAbility([i]);
    if (!emp || w.cool[i] === 0) w.moveUnit(i, ...middle);
  } else if (!atHome(base, p, i) && w.order[i] === ORDER_IDLE) w.moveUnit(i, base.aiGatherX[p]!, base.aiGatherY[p]!);
}

/** A Sky Crane with a Pillbox hooked up sets it down at the refinery with the fewest defenses, then flies back for the next. */
function bringPillbox(base: Base, p: number, i: number): void {
  const w = base.world;
  const guards = (id: number): number => {
    const [x, y] = base.middleOf(id);
    return base.buildings.filter((b, k) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'defense' && F.distance(...base.middleOf(k), x, y) <= 10 * F.ONE).length;
  };
  const pad = base.buildings.findIndex((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'pad');
  if (w.cool[i]! > 0) {
    // The next one is hooked up at a Helipad.
    if (pad >= 0 && !base.atPad(i) && !w.onTheMove(i)) w.moveUnit(i, ...base.middleOf(pad));
    return;
  }
  let post = -1;
  let least = 2;
  base.buildings.forEach((b, id) => {
    if (b.owner !== p || b.state !== B_DONE || BUILDINGS[b.type]!.role !== 'refinery') return;
    const n = guards(id);
    if (n < least) {
      post = id;
      least = n;
    }
  });
  // Scrap for it, with some to spare.
  if (post < 0 || base.players[p]!.cScrap < 100_000) return;
  const [x, y] = base.middleOf(post);
  // Beside the refinery, on the side of the enemy, turned a little each time there is no room.
  const [gx, gy] = [base.aiGatherX[p]!, base.aiGatherY[p]!];
  const far = Math.max(F.ONE, F.distance(x, y, gx, gy));
  const turn = Math.trunc(w.tick / 75) % 4;
  const [dx, dy] = [Math.trunc(((gx - x) * 5 * F.ONE) / far), Math.trunc(((gy - y) * 5 * F.ONE) / far)];
  const [ax, ay] = [[dx, dy], [-dy, dx], [dy, -dx], [-dx, -dy]][turn]!;
  if (F.distance(w.x[i]!, w.y[i]!, x + ax!, y + ay!) <= F.ONE) w.useAbility([i]);
  else if (!w.onTheMove(i) || turn !== Math.trunc((w.tick - 15) / 75) % 4) w.moveUnit(i, x + ax!, y + ay!);
}

/** A Tunnel Boring Machine takes soldiers aboard at home and comes up behind the enemy base; the soldiers go on from there. */
function tunnel(base: Base, p: number, i: number, underAttack: boolean): void {
  const w = base.world;
  if (w.cool[i]! > 0 || underAttack) return;
  const load = base.aboard(i).length;
  if (!atHome(base, p, i)) {
    if (load === 0) w.useAbility([i], base.aiGatherX[p]!, base.aiGatherY[p]!);
    return;
  }
  if (load < LOAD) {
    const coming = countOrders(base, p, i);
    if (load + coming >= LOAD) return;
    const team = idleSoldiers(base, p).slice(0, LOAD + 2 - load - coming);
    if (load + coming + team.length >= LOAD) base.board(i, team);
    return;
  }
  const [hx, hy] = base.homeOf(p);
  let goal: [Fixed, Fixed] | null = null;
  for (const [x, y] of base.enemyHomes(p)) if (!goal || F.distance(x, y, hx, hy) < F.distance(goal[0], goal[1], hx, hy)) goal = [x, y];
  if (!goal) return;
  // On the far side of its HQ, where nobody looks.
  const far = Math.max(F.ONE, F.distance(goal[0], goal[1], hx, hy));
  for (const tiles of [9, 7, -8]) {
    w.useAbility([i], goal[0] + Math.trunc(((goal[0] - hx) * tiles * F.ONE) / far), goal[1] + Math.trunc(((goal[1] - hy) * tiles * F.ONE) / far));
    if (w.inside[i]! >= 0) return;
  }
}

/** Units on their way into carrier or building `goal`. */
function countOrders(base: Base, p: number, goal: number): number {
  const w = base.world;
  let n = 0;
  for (let k = 0; k < w.unitCount; k++) if (w.alive[k] && w.team[k] === p && w.order[k] === ORDER_ENTER && w.orderTarget[k] === goal) n++;
  return n;
}

/** Soldiers with nothing to do near its gathering place. */
function idleSoldiers(base: Base, p: number): number[] {
  const w = base.world;
  const out: number[] = [];
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0 || !canGarrison(w.utype[i]!) || (w.order[i] !== ORDER_IDLE && w.order[i] !== ORDER_GUARD)) continue;
    if (w.idleGun(i) && atHome(base, p, i)) out.push(i);
  }
  return out;
}

/** Up to `places` soldiers man each building that takes them and has something to fire. */
function man(base: Base, p: number, places: number): void {
  let free: number[] | null = null;
  base.buildings.forEach((b, id) => {
    const t = BUILDINGS[b.type]!;
    if (b.owner !== p || b.state !== B_DONE || t.garrison === 0 || t.role !== 'defense') return;
    const short = Math.min(places, t.garrison) - base.garrisonOf(id).length - countOrders(base, p, base.world.unitCount + id);
    if (short <= 0) return;
    free ??= idleSoldiers(base, p);
    // Never the whole army.
    if (free.length < short * 2) return;
    base.garrison(id, free.splice(0, short));
  });
}

/** Units get out of a square a Capstone is about to hit, and soldiers without masks out of gas they stand in. */
function dodge(base: Base, p: number): void {
  const w = base.world;
  const run = (i: number, fromX: Fixed, fromY: Fixed, tiles: number): void => {
    // Straight away from it; whoever stands in its very middle goes home.
    let [dx, dy] = [w.x[i]! - fromX, w.y[i]! - fromY];
    if (Math.abs(dx) + Math.abs(dy) < F.HALF) [dx, dy] = [base.aiGatherX[p]! - fromX, base.aiGatherY[p]! - fromY];
    const d = Math.max(1, F.distance(0, 0, dx, dy));
    w.moveUnit(i, fromX + Math.trunc((dx * tiles * F.ONE) / d), fromY + Math.trunc((dy * tiles * F.ONE) / d));
  };
  for (let k = 0; k < base.strikes.length; k += STRIKE_STRIDE) {
    const strike = BUILDINGS[base.strikes[k]!]?.strike;
    if (!base.strikes[k] || !strike || w.tick >= base.strikes[k + 4]!) continue;
    const [x, y] = [base.strikes[k + 2]!, base.strikes[k + 3]!];
    const half = (strike.tiles * F.ONE) >> 1;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0 || w.onTheMove(i)) continue;
      if (Math.abs(w.x[i]! - x) <= half + F.HALF && Math.abs(w.y[i]! - y) <= half + F.HALF) run(i, x, y, strike.tiles);
    }
  }
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0 || !isSoldier(w.utype[i]!) || !w.idleGun(i) || w.onTheMove(i)) continue;
    if (FACTIONS[UNITS[w.utype[i]!]!.faction]!.masked || !w.inFoeGas(i)) continue;
    // Toward home, or on from there.
    const [x, y] = [w.x[i]!, w.y[i]!];
    const d = F.distance(x, y, base.aiGatherX[p]!, base.aiGatherY[p]!);
    const [ox, oy] = d > 4 * F.ONE ? [x - (base.aiGatherX[p]! - x), y - (base.aiGatherY[p]! - y)] : base.homeOf(p);
    const far = Math.max(1, F.distance(x, y, ox, oy));
    w.moveUnit(i, x + Math.trunc(((x - ox) * 5 * F.ONE) / far), y + Math.trunc(((y - oy) * 5 * F.ONE) / far));
  }
}

/** Sends a wave at `at`: a big one in two parts, of which the quicker units go round and come from the side. `turn` changes the side each time. */
export function attack(base: Base, p: number, wave: number[], at: [Fixed, Fixed], flank: boolean, turn: number): void {
  const w = base.world;
  if (flank && wave.length >= FLANK_LEAST) {
    const [gx, gy] = [base.aiGatherX[p]!, base.aiGatherY[p]!];
    const far = Math.max(F.ONE, F.distance(gx, gy, at[0], at[1]));
    const side = turn % 2 === 0 ? 1 : -1;
    const speed = (i: number): number => UNITS[w.utype[i]!]!.speed;
    const quick = [...wave].sort((a, b) => speed(b) - speed(a) || a - b).slice(0, Math.trunc(wave.length / 3));
    for (const s of [side, -side]) {
      const x = at[0] - Math.trunc(((at[1] - gy) * s * FLANK_TILES * F.ONE) / far);
      const y = at[1] + Math.trunc(((at[0] - gx) * s * FLANK_TILES * F.ONE) / far);
      const way = w.reachable(quick[0]!, x, y, 10);
      if (!way) continue;
      w.attackAlong(quick, [...way, ...at]);
      const others = new Set(quick);
      w.attackMove(wave.filter((i) => !others.has(i)), at[0], at[1]);
      return;
    }
  }
  w.attackMove(wave, at[0], at[1]);
}

/** A few quick units go for the harvesters at an enemy refinery away from the enemy's HQ. Returns who went. */
export function raid(base: Base, p: number, ready: readonly number[], size: number): number[] {
  const w = base.world;
  let goal = -1;
  let best = 0;
  base.buildings.forEach((b, id) => {
    if (!w.foes(b.owner, p) || !base.known(id, p) || !base.targetable(id, p) || BUILDINGS[b.type]!.role !== 'refinery') return;
    const d = F.distance(...base.middleOf(id), ...base.homeOf(b.owner));
    if (goal < 0 || d > best) {
      goal = id;
      best = d;
    }
  });
  if (goal < 0) return [];
  // Quick, and good against the armor of harvesters.
  const party = ready
    .filter((i) => {
      const u = UNITS[w.utype[i]!]!;
      return u.speed >= 160 && u.cost <= 1200 && !w.flies(i);
    })
    .sort((a, b) => UNITS[w.utype[b]!]!.speed - UNITS[w.utype[a]!]!.speed || a - b)
    .slice(0, size);
  if (party.length < size) return [];
  const [x, y] = base.middleOf(goal);
  // Where its harvesters come and go: the field nearest to it.
  let field: [Fixed, Fixed] = [x, y];
  let near = 16 * F.ONE;
  for (const f of base.fields) {
    const d = F.distance(F.fromInt(f.x), F.fromInt(f.y), x, y);
    if (d < near) {
      near = d;
      field = [F.fromInt(f.x), F.fromInt(f.y)];
    }
  }
  w.attackMove(party, ...field);
  return party;
}
