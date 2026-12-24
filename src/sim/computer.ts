import computerData from '../../data/computer.json';
import { NEUTRAL, isVehicle, type Base } from './base';
import { ARMOR_STRUCTURE, BUILDINGS, COMBAT, FACTIONS, UNITS, WEAPONS, type BuildingRole, type BuildingType } from './catalog';
import { ORDER_ENTER, ORDER_GUARD, ORDER_IDLE, ORDER_MEND } from './commands';
import { fetchCrates } from './crates';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { B_DONE, B_GONE, B_RISING, PLACE_OK, lockReason, unitNeeds } from './placement';
import { FULL_CHARGE, bestStrike, launchStrike } from './strikes';
import { attack, raid, supportWanted, tactics } from './tactics';

/**
 * The computer player. It starts with what everybody starts with and sees what its side
 * sees; the levels (data/computer.json) differ only in what it does with that. Every
 * decision is made afresh from what stands on the map, so what was destroyed is built
 * again, and a saved match needs little more than the match itself.
 */

export interface Level {
  name: string;
  thinkTicks: number;
  /** Buildings going up at a time. */
  sites: number;
  refineries: number;
  harvesters: number;
  quarries: number;
  barracks: number;
  factories: number;
  defenses: number;
  antiAir: number;
  armyBase: number;
  armyPerMinute: number;
  techTicks: number;
  topTicks: number;
  capstoneTicks: number;
  firstWaveTicks: number;
  waveTicks: number;
  waveWorth: number;
  waveGrowth: number;
  sendPercent: number;
  waveCap: number;
  armyMax: number;
  jobScrap: number;
  /** 1: it trains what works best against the units it has seen. */
  counters: number;
  abilities: number;
  scouts: number;
  /** Vehicles below this much of their HP go home for repair. */
  retreatPercent: number;
  /** Helipads and Capacitor Banks. */
  extras: number;
  /** Tech buildings it wants to hold at a time, with an Engineer in each. */
  tech: number;
  /** Soldiers in each defense that takes them. */
  garrison: number;
  /** 1: units leave gas, and squares a Capstone is about to hit. */
  dodge: number;
  /** 1: part of a big wave goes round and comes from the side. */
  flank: number;
  /** How often a few quick units go for harvesters (0: never), and how many. */
  raidTicks: number;
  raidSize: number;
  /** 1: it builds its way out to salvage fields beyond its base. */
  expand: number;
}

export const LEVELS: readonly Level[] = computerData.levels;
const WEIGHTS: readonly number[] = UNITS.map((u) => (computerData.weights as Record<string, number>)[u.id] ?? 0);

/** What a computer player remembers, AI_STRIDE values each: the worth of the enemy units it has seen by armor class, its scout (unit + 1), when the next one goes and where to. */
export const AI_STRIDE = 8;
const AI_SEEN = 0;
const AI_SCOUT = 5;
const AI_SCOUT_AT = 6;
const AI_SCOUT_LEG = 7;

/** A field with less than this left counts as empty (it grows back slowly). */
const FIELD_WORTH = 800;
/** How near a refinery serves a field (tiles, between their middles). */
const SERVES_TILES = 16;
/** Enemy units this near to a building of its own are an attack (tiles). */
const ALARM_TILES = 13;
/** What it saw of the enemy counts for less and less over about this long. */
const FORGET_TICKS = 2700;
/** Harvesters for each refinery. */
const PER_REFINERY = 3;
/** How often it sends somebody for the crates it has seen. */
const CRATE_TICKS = 300;
/** New buildings on the way to a field beyond its reach, at most this many tiles off. */
const EXPAND_TILES = 70;

/** What it knows this time round. */
interface Survey {
  harvesters: number[];
  /** The Scrap worth of its fighting units, and of each unit type with those in training. */
  army: number;
  have: number[];
  /** Enemy units in sight near its buildings: the one nearest its HQ, and their worth. */
  threat: number;
  threatWorth: number;
  /** Enemy aircraft in sight. */
  sky: number;
}

/** Computer player `p` looks at the match and gives its orders. */
export function think(base: Base, p: number, level: Level): void {
  const s = survey(base, p, level);
  build(base, p, level, s);
  train(base, p, level, s);
  mend(base, p);
  sendHarvesters(base, p, s);
  engineers(base, p, level, s);
  if (level.capstoneTicks) strike(base, p);
  if (level.scouts) scout(base, p);
  fight(base, p, level, s);
  if (level.abilities) {
    abilities(base, p);
    tactics(base, p, level, s.threatWorth > 0);
  }
}

function survey(base: Base, p: number, level: Level): Survey {
  const w = base.world;
  const s: Survey = { harvesters: [], army: 0, have: UNITS.map(() => 0), threat: -1, threatWorth: 0, sky: 0 };
  const own = base.buildings.filter((b, id) => b.owner === p && b.state !== B_GONE && !base.isBarrier(id) && !base.isTech(id));
  const [hx, hy] = base.homeOf(p);
  const seen = [0, 0, 0, 0, 0];
  let nearest = 0;
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i]) continue;
    const u = UNITS[w.utype[i]!]!;
    if (w.team[i] === p) {
      s.have[u.index]! += u.cost;
      if (u.role === 'harvester') s.harvesters.push(i);
      else if (u.weapon >= 0) s.army += u.cost;
      continue;
    }
    if (w.inside[i]! >= 0 || !w.foes(w.team[i]!, p) || !w.sees(p, w.x[i]!, w.y[i]!)) continue;
    seen[u.armor]! += u.cost;
    if (w.flies(i)) s.sky++;
    if (u.weapon < 0) continue;
    const reach = ALARM_TILES * F.ONE;
    if (!own.some((b) => Math.abs(F.fromInt(b.tx + 1) - w.x[i]!) <= reach && Math.abs(F.fromInt(b.ty + 1) - w.y[i]!) <= reach)) continue;
    s.threatWorth += u.cost;
    const d = F.distance(w.x[i]!, w.y[i]!, hx, hy);
    if (s.threat < 0 || d < nearest) {
      s.threat = i;
      nearest = d;
    }
  }
  for (const b of own) for (const u of b.queue) s.have[u]! += UNITS[u]!.cost;
  // What it saw fades in a few minutes, so that it knows what it will meet again.
  const o = p * AI_STRIDE + AI_SEEN;
  for (let a = 0; a < seen.length; a++) base.ai[o + a] = Math.max(seen[a]!, base.ai[o + a]! - Math.trunc((base.ai[o + a]! * level.thinkTicks) / FORGET_TICKS));
  return s;
}

// ---- the base ------------------------------------------------------------------

/** The Scrap worth of army it wants to have by update `tick`. */
function guardWorth(level: Level, tick: number): number {
  return level.armyBase + Math.trunc((level.armyPerMinute * tick) / 900);
}

/** The next building it wants, by role; the earlier ones first. `army`: only with units enough to guard it all. */
interface Want {
  role: BuildingRole;
  count: number;
  tier?: number;
  army?: boolean;
}

function wants(level: Level, tick: number, faction: number, sky: number): Want[] {
  const all: Want[] = [
    { role: 'power', count: 1 },
    { role: 'refinery', count: 1 },
    { role: 'barracks', count: 1 },
    { role: 'refinery', count: Math.min(2, level.refineries) },
    { role: 'factory', count: 1 },
  ];
  const later = (role: BuildingRole, count: number, tier?: number): void => {
    if (count > 0) all.push(tier === undefined ? { role, count, army: true } : { role, count, tier, army: true });
  };
  later('defense', 1);
  later('radar', 1);
  later('refinery', Math.min(3, level.refineries));
  if (level.techTicks && tick >= level.techTicks) later('lab', 1, 2);
  later('repair', level.retreatPercent > 0 || level.counters ? 1 : 0);
  later('defense', level.defenses);
  later('pad', level.extras);
  later('bank', level.extras);
  later('barracks', faction === chemical ? level.barracks + 1 : level.barracks);
  later('factory', level.factories);
  if (level.topTicks && tick >= level.topTicks) later('lab', 1, 3);
  later('refinery', level.refineries);
  later('quarry', level.quarries);
  if (level.capstoneTicks && tick >= level.capstoneTicks) later('capstone', 1);
  if (sky > 0) all.splice(5, 0, { role: 'antiAir' as BuildingRole, count: Math.min(level.antiAir, (sky + 1) >> 1) });
  return all;
}

/** Chemical Engineering fights with soldiers, so it wants more barracks. */
const chemical = FACTIONS.findIndex((f) => f.masked === 1);

/** Whether a defense is only good against aircraft. */
function skyOnly(t: BuildingType): boolean {
  return t.weapon >= 0 && WEAPONS[t.weapon]!.ground === 0;
}

function build(base: Base, p: number, level: Level, s: Survey): void {
  if (base.players[p]!.headless) return;
  const { faction, powerMade, powerUsed } = base.players[p]!;
  const own = base.buildings.filter((b) => b.owner === p && (b.state === B_RISING || b.state === B_DONE));
  const rising = own.filter((b) => b.state === B_RISING);
  // Everything waits for the first refinery: without one there is no more Scrap to come.
  if (rising.length >= (earns(base, p) ? level.sites : 1)) return;
  // Power as it will be once everything going up stands.
  let spare = powerMade - powerUsed;
  for (const b of rising) spare += BUILDINGS[b.type]!.power;
  const plant = BUILDINGS.find((t) => t.faction === faction && t.role === 'power')!;
  if (spare < 0) {
    if (!rising.some((b) => b.type === plant.index)) base.computerBuilds(p, plant.index, ...base.homeTile(p));
    return;
  }
  const guard = guardWorth(level, base.clock);
  for (const want of wants(level, base.clock, faction, s.sky)) {
    const sky = (want.role as string) === 'antiAir';
    const types = BUILDINGS.filter((t) => t.faction === faction && (sky ? t.role === 'defense' && skyOnly(t) : t.role === want.role && !(t.role === 'defense' && skyOnly(t)) && (want.tier === undefined || t.tier === want.tier)));
    const have = own.filter((b) => types.some((t) => t.index === b.type)).length;
    if (types.length === 0 || have >= want.count) continue;
    if (want.army && (s.army < guard || s.threatWorth > 0)) return;
    // The best of them it may build: heavy defenses once there is a lab.
    const t = types.filter((x) => lockReason(base.place, p, faction, x.index) === PLACE_OK).at(-1);
    if (!t) continue;
    if (spare + t.power < 0) {
      base.computerBuilds(p, plant.index, ...base.homeTile(p));
      return;
    }
    if (place(base, p, level, t, have)) return;
  }
}

/** Whether player p has a refinery at work. */
function earns(base: Base, p: number): boolean {
  return base.buildings.some((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'refinery');
}

/** Puts a building of type `t` where it belongs; `have` of its kind stand already. Returns whether there was room. */
function place(base: Base, p: number, level: Level, t: BuildingType, have: number): boolean {
  const [hx, hy] = base.homeTile(p);
  if (t.role === 'refinery') {
    const f = nextField(base, p, level);
    if (f < 0) return false;
    const { x, y } = base.fields[f]!;
    const spot = base.spotToward(p, t.index, x, y, EXPAND_TILES);
    if (!spot) return false;
    const near = F.distance(F.fromInt(spot[0]), F.fromInt(spot[1]), F.fromInt(x), F.fromInt(y)) <= SERVES_TILES * F.ONE;
    if (near || have === 0 || !level.expand) return base.computerBuildsAt(p, t.index, spot);
    // Too far off: a power plant on the way brings the field nearer.
    const plant = BUILDINGS.find((x) => x.faction === t.faction && x.role === 'power')!;
    const step = base.spotToward(p, plant.index, x, y, EXPAND_TILES);
    return !!step && base.computerBuildsAt(p, plant.index, step);
  }
  if (t.role === 'defense') {
    // In front of the base, and by turns at a refinery.
    const outposts = base.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'refinery');
    const post = have % 2 === 1 ? outposts[(have >> 1) % Math.max(1, outposts.length)] : undefined;
    if (post) return base.computerBuilds(p, t.index, post.tx, post.ty);
    const spot = base.spotToward(p, t.index, base.aiGatherX[p]! >> F.FRACTION_BITS, base.aiGatherY[p]! >> F.FRACTION_BITS, 24);
    return !!spot && base.computerBuildsAt(p, t.index, spot);
  }
  return base.computerBuilds(p, t.index, hx, hy);
}

/** The salvage field for its next refinery: the nearest to its HQ with plenty in it and none of its refineries near, away from the enemy; or -1. */
function nextField(base: Base, p: number, level: Level): number {
  const w = base.world;
  const [hx, hy] = base.homeOf(p);
  const at = (b: { tx: number; ty: number }): [Fixed, Fixed] => [F.fromInt(b.tx + 1), F.fromInt(b.ty + 1)];
  let best = -1;
  let bestD = 0;
  base.fields.forEach((f, k) => {
    const [x, y] = [F.fromInt(f.x), F.fromInt(f.y)];
    if (f.amount < f.max >> 2) return;
    const d = F.distance(hx, hy, x, y);
    if (d > (level.expand ? EXPAND_TILES : 34) * F.ONE) return;
    for (const [id, b] of base.buildings.entries()) {
      if ((b.state !== B_RISING && b.state !== B_DONE) || base.isTech(id)) continue;
      const far = F.distance(...at(b), x, y);
      if (b.owner === p ? BUILDINGS[b.type]!.role === 'refinery' && far <= SERVES_TILES * F.ONE : far <= 18 * F.ONE && (!w.foes(b.owner, p) || base.known(id, p) || BUILDINGS[b.type]!.role === 'hq')) return;
    }
    if (best < 0 || d < bestD) {
      best = k;
      bestD = d;
    }
  });
  return best;
}

/** Damaged buildings are repaired, and its shops research. */
function mend(base: Base, p: number): void {
  for (const b of base.buildings) {
    if (b.owner !== p || b.state !== B_DONE) continue;
    if (b.hp < BUILDINGS[b.type]!.hp) b.repairing = 1;
    if (!b.research) {
      const k = COMBAT.upgrades.findIndex((_, n) => base.mayResearch(b, n));
      if (k >= 0) b.research = 1 + k;
    }
  }
}

/** Harvesters on a field that is as good as empty go to one with more in it, not too far from a refinery. */
function sendHarvesters(base: Base, p: number, s: Survey): void {
  const w = base.world;
  const refineries = base.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'refinery');
  if (refineries.length === 0) return;
  const crowd = base.fields.map(() => 0);
  for (const i of s.harvesters) if (base.hField[i]! >= 0) crowd[base.hField[i]!]!++;
  /** How good a field is: near a refinery, with much in it, and not crowded. */
  const cost = (k: number): number => {
    const f = base.fields[k]!;
    if (f.amount < FIELD_WORTH) return -1;
    const [x, y] = [F.fromInt(f.x), F.fromInt(f.y)];
    if (w.foeNear(p, x, y, 8 * F.ONE)) return -1;
    let d = -1;
    for (const b of refineries) {
      const far = F.distance(F.fromInt(b.tx + 1), F.fromInt(b.ty + 2), x, y);
      if (d < 0 || far < d) d = far;
    }
    return d > 60 * F.ONE ? -1 : d + crowd[k]! * 6 * F.ONE;
  };
  for (const i of s.harvesters) {
    // On its way back, it goes on with what it has.
    if (base.cargo[i]! > 0) continue;
    const now = base.hField[i]!;
    const here = now >= 0 ? cost(now) : -1;
    let best = -1;
    let bestC = here < 0 ? 1 << 30 : here - 14 * F.ONE; // worth a change only when clearly better
    base.fields.forEach((_, k) => {
      if (k === now) return;
      const c = cost(k);
      if (c >= 0 && c < bestC) {
        best = k;
        bestC = c;
      }
    });
    if (best < 0) continue;
    if (now >= 0) crowd[now]!--;
    crowd[best]!++;
    base.startHarvest(i, best);
    base.hRefinery[i] = -1;
  }
}

// ---- Engineers and tech buildings ----------------------------------------------

/** It trains an Engineer no more often than this, so that a spot it keeps losing doesn't eat its Scrap. */
const ENGINEER_TICKS = 1200;
/** Not in the first minutes: its base comes first. */
const FIRST_ENGINEER_TICKS = 2700;
/** Enemies this near to a tech building keep its Engineers away (tiles). */
const TECH_DANGER_TILES = 14;

/** Its Engineers go into tech buildings nobody holds, the nearest first; without one to go to, they repair. */
function engineers(base: Base, p: number, level: Level, s: Survey): void {
  const w = base.world;
  const { faction } = base.players[p]!;
  const type = UNITS.find((u) => u.faction === faction && u.engineer === 1)!.index;
  const free: number[] = [];
  let onTheWay = 0;
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i] || w.team[i] !== p || w.utype[i] !== type || w.inside[i]! >= 0) continue;
    if (w.order[i] === ORDER_ENTER) onTheWay++;
    else free.push(i);
  }
  const held = base.buildings.filter((b, id) => b.owner === p && base.isTech(id)).length;
  const open = level.tech > held + onTheWay ? openTech(base, p) : [];
  let wanted = Math.min(open.length, level.tech - held - onTheWay);
  for (const id of open.slice(0, Math.max(0, wanted))) {
    if (free.length === 0) break;
    const [x, y] = base.middleOf(id);
    const far = (u: number): number => F.distance(w.x[u]!, w.y[u]!, x, y);
    const u = free.reduce((a, b) => (far(b) < far(a) ? b : a));
    base.garrison(id, [u]);
    if (w.order[u] === ORDER_ENTER) free.splice(free.indexOf(u), 1);
    wanted--;
  }
  // The others mend the most damaged building at home.
  const idle = free.filter((u) => w.order[u] !== ORDER_MEND);
  if (idle.length > 0 && s.threatWorth === 0) {
    let worst = -1;
    base.buildings.forEach((b, id) => {
      if (b.owner !== p || base.isTech(id) || base.isBarrier(id) || !base.mendable(id, p)) return;
      const left = (n: number): number => Math.trunc((base.buildings[n]!.hp * 1000) / BUILDINGS[base.buildings[n]!.type]!.hp);
      if (worst < 0 || left(id) < left(worst)) worst = id;
    });
    if (worst >= 0) base.sendMenders(worst, idle);
  }
  if (wanted <= 0 || free.length > 0 || s.threatWorth > 0 || w.tick < FIRST_ENGINEER_TICKS || w.tick % ENGINEER_TICKS >= level.thinkTicks || s.army < guardWorth(level, w.tick) >> 1) return;
  const makers = base.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.trains.includes(type));
  if (makers.length === 0 || makers.some((b) => b.queue.includes(type))) return;
  // Behind the one being trained, whose Scrap is partly paid.
  makers.reduce((a, b) => (b.queue.length < a.queue.length ? b : a)).queue.splice(1, 0, type);
}

/** The tech buildings that are nobody's, nearer to its HQ than to an enemy's (or about halfway) and with no armed enemy in sight near them; the nearest first. */
function openTech(base: Base, p: number): number[] {
  const w = base.world;
  const home = base.homeOf(p);
  const foes = base.enemyHomes(p);
  const out: [number, number][] = [];
  base.buildings.forEach((b, id) => {
    if (b.owner !== NEUTRAL || !base.isTech(id)) return;
    const at = base.middleOf(id);
    const d = F.distance(...at, ...home);
    if (foes.some((h) => F.distance(...at, ...h) * 11 < d * 10) || w.foeNear(p, ...at, TECH_DANGER_TILES * F.ONE)) return;
    // One of its own side is on its way there already.
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.order[i] === ORDER_ENTER && w.orderTarget[i] === w.unitCount + id && !w.foes(w.team[i]!, p)) return;
    out.push([id, d]);
  });
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([id]) => id);
}

// ---- units ---------------------------------------------------------------------

/** Queues what it needs most, in as many buildings at a time as it can pay for. */
function train(base: Base, p: number, level: Level, s: Survey): void {
  const { faction, cScrap } = base.players[p]!;
  if (!earns(base, p) && s.threatWorth === 0) return;
  const makers = base.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.trains.length > 0);
  const idle = makers.filter((b) => b.queue.length === 0);
  let jobs = makers.length - idle.length;
  const refineries = base.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'refinery').length;
  const { harvester } = FACTIONS[faction]!;
  const queued = makers.reduce((n, b) => n + b.queue.filter((u) => u === harvester).length, 0);
  // Harvesters first: they pay for the rest.
  if (queued === 0 && s.harvesters.length < Math.min(level.harvesters, refineries * PER_REFINERY) && (s.threatWorth === 0 || s.harvesters.length === 0)) {
    const k = idle.findIndex((b) => BUILDINGS[b.type]!.trains.includes(harvester));
    if (k >= 0) {
      idle.splice(k, 1)[0]!.queue.push(harvester);
      jobs++;
    }
  }
  const allowed = 1 + Math.trunc(cScrap / 100 / level.jobScrap);
  if (base.unitsOf(p) >= base.unitCap - 8) return;
  if (level.armyMax && s.army * 100 >= guardWorth(level, base.clock) * level.armyMax) return;
  // One supporting unit at a time, once there is an army for it to support.
  if (jobs < allowed && s.army >= guardWorth(level, base.clock)) {
    const u = supportWanted((t) => Math.trunc(s.have[t]! / UNITS[t]!.cost), faction, LEVELS.indexOf(level) + 1);
    const k = u < 0 || unitNeeds(base, p, u) >= 0 ? -1 : idle.findIndex((b) => BUILDINGS[b.type]!.trains.includes(u));
    if (k >= 0) {
      idle.splice(k, 1)[0]!.queue.push(u);
      jobs++;
    }
  }
  while (jobs < allowed && idle.length > 0) {
    let best = -1;
    let bestAt = 0;
    let bestScore = 0;
    idle.forEach((b, at) => {
      for (const u of BUILDINGS[b.type]!.trains) {
        if (!WEIGHTS[u] || unitNeeds(base, p, u) >= 0) continue;
        const score = Math.trunc((WEIGHTS[u]! * (level.counters ? counter(base, p, u) : 100) * 1000) / (s.have[u]! + UNITS[u]!.cost));
        if (score > bestScore) {
          best = u;
          bestAt = at;
          bestScore = score;
        }
      }
    });
    if (best < 0) return;
    idle.splice(bestAt, 1)[0]!.queue.push(best);
    s.have[best]! += UNITS[best]!.cost;
    jobs++;
  }
}

/** How well unit type `u` does against what player `p` has seen of the enemy, in percent. */
function counter(base: Base, p: number, u: number): number {
  const o = p * AI_STRIDE + AI_SEEN;
  let sum = 0;
  let worth = 0;
  for (let a = 0; a <= 4; a++) {
    if (a === ARMOR_STRUCTURE) continue;
    const seen = base.ai[o + a]!;
    const w = [UNITS[u]!.weapon, UNITS[u]!.second].filter((k) => k >= 0).map((k) => WEAPONS[k]!);
    const best = Math.max(0, ...w.filter((x) => (a === 4 ? x.air : x.ground)).map((x) => COMBAT.damagePercent[x.type]![a]!));
    sum += best * seen;
    worth += seen;
  }
  // Until it has seen something, everything is as good.
  return worth < 500 ? 100 : 20 + Math.trunc(sum / worth);
}

// ---- fighting --------------------------------------------------------------------

function fight(base: Base, p: number, level: Level, s: Survey): void {
  const w = base.world;
  const [gx, gy] = [base.aiGatherX[p]!, base.aiGatherY[p]!];
  const goal = base.computerTarget(p, gx, gy);
  const at = goal >= 0 ? base.middleOf(goal) : null;
  const bays = base.buildings.flatMap((b, id) => (b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'repair' ? [id] : []));
  if (level.retreatPercent && bays.length > 0) retreat(base, p, level, bays);
  const ready = base.march(p, gx, gy, goal, true).filter((i) => i !== base.ai[p * AI_STRIDE + AI_SCOUT]! - 1 && (bays.length === 0 || !isVehicle(w.utype[i]!) || w.hp[i]! * 100 >= w.maxHp(i) * level.retreatPercent * 2));
  // Under attack: everyone at home who is needed goes for it.
  if (s.threat >= 0) {
    let worth = 0;
    const guards: number[] = [];
    const [tx, ty] = [w.x[s.threat]!, w.y[s.threat]!];
    for (const i of [...ready].sort((a, b) => F.distance(w.x[a]!, w.y[a]!, tx, ty) - F.distance(w.x[b]!, w.y[b]!, tx, ty) || a - b)) {
      if (worth >= s.threatWorth * 2) break;
      worth += UNITS[w.utype[i]!]!.cost;
      guards.push(i);
    }
    w.attackMove(guards, tx, ty);
    return;
  }
  // Now and then somebody at home fetches a crate.
  if (level.scouts && w.tick % CRATE_TICKS < level.thinkTicks && base.setup.crates) {
    const sent = fetchCrates(base, p, ready);
    for (const i of sent) ready.splice(ready.indexOf(i), 1);
  }
  if (!at || ready.length === 0) return;
  if (base.players.length > 2 && base.clock >= COMBAT.opponent.allOutTicks) {
    // Late in a match of more than two everyone goes as soon as they are trained, so that matches end.
    w.attackMove(ready, at[0], at[1]);
    return;
  }
  if (level.raidTicks && base.clock >= level.raidTicks * 2 && w.tick % level.raidTicks < level.thinkTicks) raid(base, p, ready, level.raidSize);
  if (base.clock < base.aiNextWave[p]!) return;
  const worth = ready.reduce((n, i) => n + UNITS[w.utype[i]!]!.cost, 0);
  const wanted = level.waveWorth + level.waveGrowth * base.aiWaves[p]!;
  const late = base.clock - base.aiNextWave[p]!;
  // Not strong enough yet: it waits, but not for ever.
  if (worth < wanted && late < level.waveTicks && base.unitsOf(p) < base.unitCap - 20) return;
  const most = Math.max(1, Math.trunc((ready.length * level.sendPercent) / 100));
  const wave: number[] = [];
  let sent = 0;
  for (const i of ready) {
    if (wave.length >= most || (level.waveCap && sent >= wanted)) break;
    wave.push(i);
    sent += UNITS[w.utype[i]!]!.cost;
  }
  attack(base, p, wave, at, level.flank === 1, base.aiWaves[p]!);
  base.aiWaves[p]!++;
  base.aiNextWave[p] = base.clock + level.waveTicks;
}

/** Badly damaged vehicles away from home drive to a repair building. */
function retreat(base: Base, p: number, level: Level, bays: number[]): void {
  const w = base.world;
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0 || !isVehicle(w.utype[i]!) || UNITS[w.utype[i]!]!.weapon < 0 || w.flies(i)) continue;
    if (w.hp[i]! * 100 >= w.maxHp(i) * level.retreatPercent || w.onTheMove(i)) continue;
    let bay = bays[0]!;
    let bestD = 0;
    for (const id of bays) {
      const d = F.distance(w.x[i]!, w.y[i]!, ...base.middleOf(id));
      if (id === bays[0] || d < bestD) {
        bay = id;
        bestD = d;
      }
    }
    if (bestD <= COMBAT.opponent.gatherTiles * F.ONE) continue;
    const [bx, by] = base.middleOf(bay);
    w.moveUnit(i, bx, by + 3 * F.ONE);
  }
}

/** A quick unit goes round to look at the enemy bases and the fields between, one at a time. */
function scout(base: Base, p: number): void {
  const w = base.world;
  const o = p * AI_STRIDE;
  const spots: [Fixed, Fixed][] = base.enemyHomes(p);
  if (spots.length === 0) return;
  let u = base.ai[o + AI_SCOUT]! - 1;
  if (u >= 0 && (!w.alive[u] || w.team[u] !== p)) {
    u = -1;
    base.ai[o + AI_SCOUT] = 0;
    base.ai[o + AI_SCOUT_AT] = w.tick + 2700;
  }
  if (u < 0) {
    if (w.tick < Math.max(1800, base.ai[o + AI_SCOUT_AT]!)) return;
    let bestV = 0;
    for (let i = 0; i < w.unitCount; i++) {
      const t = UNITS[w.utype[i]!]!;
      if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0 || t.weapon < 0 || t.cost > 700 || (w.order[i] !== ORDER_IDLE && w.order[i] !== ORDER_GUARD)) continue;
      if (t.speed > bestV) {
        bestV = t.speed;
        u = i;
      }
    }
    if (u < 0) return;
    base.ai[o + AI_SCOUT] = u + 1;
    base.ai[o + AI_SCOUT_LEG] = 0;
  } else if (w.order[u] !== ORDER_IDLE && w.order[u] !== ORDER_GUARD) return;
  const leg = base.ai[o + AI_SCOUT_LEG]!;
  // Enemy bases and fields by turns, then home.
  const [hx, hy] = base.homeOf(p);
  const stops: [Fixed, Fixed][] = [...base.fields.map((f): [Fixed, Fixed] => [F.fromInt(f.x), F.fromInt(f.y)]).filter(([x, y]) => F.distance(x, y, hx, hy) > 40 * F.ONE), ...spots];
  if (leg >= stops.length) {
    base.ai[o + AI_SCOUT] = 0;
    base.ai[o + AI_SCOUT_AT] = w.tick + 2700;
    w.moveUnit(u, base.aiGatherX[p]!, base.aiGatherY[p]!);
    return;
  }
  // The farthest first: that is where the enemy is.
  stops.sort((a, b) => F.distance(b[0], b[1], hx, hy) - F.distance(a[0], a[1], hx, hy) || a[0] - b[0] || a[1] - b[1]);
  w.moveUnit(u, ...stops[leg]!);
  base.ai[o + AI_SCOUT_LEG] = leg + 1;
}

function strike(base: Base, p: number): void {
  base.buildings.forEach((b, id) => {
    if (b.owner !== p || b.state !== B_DONE || !BUILDINGS[b.type]!.strike || b.charge < FULL_CHARGE) return;
    const at = bestStrike(base, p, BUILDINGS[b.type]!.strike!);
    if (at) launchStrike(base, id, ...at);
  });
}

/** Units in a fight use what they have: Overdrive and Stim while they are healthy. Defenses in a fight get their Surge. */
function abilities(base: Base, p: number): void {
  const w = base.world;
  const use: number[] = [];
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0 || w.cool[i]! > 0) continue;
    const kind = UNITS[w.utype[i]!]!.ability;
    if ((kind !== 'overdrive' && kind !== 'stim') || w.hp[i]! * 2 < w.maxHp(i) || w.idleGun(i)) continue;
    use.push(i);
  }
  if (use.length > 0) w.useAbility(use);
  if (base.players[p]!.surgeCool > 0) return;
  const guns = base.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'defense' && b.target >= 0).length;
  if (guns >= 2) base.buildings.forEach((b, id) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.role === 'bank' && base.startSurge(id));
}
