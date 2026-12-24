import raw from '../../data/crates.json';
import type { Base } from './base';
import { BUILDINGS, RANK_ELITE, UNITS } from './catalog';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { B_DONE, B_GONE } from './placement';
import { SMALL } from './map';

/**
 * Supply crates (MatchSetup.crates): they fall from the sky at random spots, and the
 * first ground unit to get to one opens it. What is inside comes from the match's own
 * random numbers when it is opened, so nobody can know before.
 */

export type CrateId = 'scrap' | 'firepower' | 'armor' | 'speed' | 'rank' | 'repair' | 'scan' | 'unit';
interface CrateRules {
  firstTicks: number;
  everyTicks: number;
  extra: number;
  fallTicks: number;
  clearTiles: number;
  reach: Fixed;
  radius: Fixed;
  firepowerPercent: number;
  armorPercent: number;
  speedPercent: number;
  scrap: number;
  scanTicks: number;
  scanTiles: number;
  kinds: { id: CrateId; weight: number; name: string; note: string }[];
}
export const CRATES = raw as unknown as CrateRules;

/** Most crates on a map at once. */
export const MAX_CRATES = 12;
/** Values per crate, in the rules: 1 for a crate (0 for none), its middle x and y (sub-tiles), the update at which it lands, and a bit for each side that has seen it. In a snapshot: x, y, and updates until it lands. */
export const CRATE_STRIDE = 5;
export const CRATE_SHOWN = 3;

/** [EV_CRATE, 0, x, y, updates until it lands, 0, 0]: a crate starts to fall. */
export const EV_CRATE = 30;
/** [EV_CRATE_OPENED, kind, x, y, player, the new unit's type or -1, 0] */
export const EV_CRATE_OPENED = 31;

/** Bits of World.perk: what a crate gave a unit for good. */
export const PERK_FIRE = 1;
export const PERK_ARMOR = 2;
export const PERK_SPEED = 4;

/** Runs once an update in a match with crates. */
export function updateCrates(base: Base): void {
  const w = base.world;
  const all = base.crates;
  if (w.tick >= CRATES.firstTicks && w.tick % CRATES.everyTicks === 0) drop(base);
  if (w.tick % 3 !== 0) return;
  for (let k = 0; k < all.length; k += CRATE_STRIDE) {
    if (!all[k]) continue;
    const [x, y] = [all[k + 1]!, all[k + 2]!];
    if (w.fogOn) for (let p = 0; p < base.players.length; p++) if (w.sees(p, x, y)) all[k + 4]! |= 1 << w.sideOf[p]!;
    if (w.tick < all[k + 3]!) continue;
    // Something was built on it, or the bridge below it fell.
    if (w.map.blocked[w.map.cellAt(x, y)]) {
      all[k] = 0;
      continue;
    }
    let by = -1;
    let bestD = CRATES.reach + 1;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.inside[i]! >= 0 || Math.abs(w.x[i]! - x) >= bestD || Math.abs(w.y[i]! - y) >= bestD || w.flies(i)) continue;
      const d = F.distance(w.x[i]!, w.y[i]!, x, y);
      if (d < bestD) {
        by = i;
        bestD = d;
      }
    }
    if (by < 0) continue;
    all[k] = 0;
    open(base, by, x, y);
  }
}

/** Another crate starts to fall somewhere out in the open, when there are not enough. */
function drop(base: Base): void {
  const w = base.world;
  const all = base.crates;
  let lying = 0;
  let free = -1;
  for (let k = all.length - CRATE_STRIDE; k >= 0; k -= CRATE_STRIDE) {
    if (all[k]) lying++;
    else free = k;
  }
  if (free < 0 || lying >= base.players.length + CRATES.extra) return;
  const { width, height } = w.map;
  const main = w.map.mainRegion[SMALL];
  for (let tries = 0; tries < 40; tries++) {
    const tx = 2 + w.rng.nextInt(width - 4);
    const ty = 2 + w.rng.nextInt(height - 4);
    if (w.map.region[SMALL][ty * width + tx] !== main) continue;
    const far = CRATES.clearTiles;
    if (base.buildings.some((b) => b.state !== B_GONE && Math.abs(b.tx + 1 - tx) < far && Math.abs(b.ty + 1 - ty) < far)) continue;
    const [x, y] = [F.fromInt(tx) + F.HALF, F.fromInt(ty) + F.HALF];
    all.set([1, x, y, w.tick + CRATES.fallTicks, 0], free);
    w.emit(EV_CRATE, 0, x, y, CRATES.fallTicks, 0, 0);
    return;
  }
}

/** Unit i opens the crate at (x, y). */
function open(base: Base, i: number, x: Fixed, y: Fixed): void {
  const w = base.world;
  let roll = w.rng.nextInt(CRATES.kinds.reduce((n, c) => n + c.weight, 0));
  let kind = 0;
  while (roll >= CRATES.kinds[kind]!.weight) roll -= CRATES.kinds[kind++]!.weight;
  openAs(base, i, x, y, kind);
}

/** The same with what is inside given. */
export function openAs(base: Base, i: number, x: Fixed, y: Fixed, kind: number): void {
  const w = base.world;
  const p = w.team[i]!;
  let unit = -1;
  const each = (help: (j: number) => void): void => {
    for (let j = 0; j < w.unitCount; j++) if (w.alive[j] && w.team[j] === p && w.inside[j]! < 0 && (j === i || F.distance(w.x[j]!, w.y[j]!, x, y) <= CRATES.radius)) help(j);
  };
  switch (CRATES.kinds[kind]!.id) {
    case 'firepower':
      each((j) => (w.perk[j]! |= PERK_FIRE));
      break;
    case 'armor':
      each((j) => (w.perk[j]! |= PERK_ARMOR));
      break;
    case 'speed':
      each((j) => (w.perk[j]! |= PERK_SPEED));
      break;
    case 'rank':
      each((j) => {
        if (w.rank[j]! < RANK_ELITE) w.promote(j);
      });
      break;
    case 'repair':
      for (let j = 0; j < w.unitCount; j++) if (w.alive[j] && w.team[j] === p) w.hp[j] = w.maxHp(j);
      for (const b of base.buildings) if (b.owner === p && b.state === B_DONE) b.hp = BUILDINGS[b.type]!.hp;
      break;
    case 'scan':
      base.scanUntil[w.sideOf[p]!] = w.tick + CRATES.scanTicks;
      break;
    case 'unit': {
      // One of its faction's fighting units that need no lab, from a factory where there is one.
      const { faction } = base.players[p]!;
      const makes = (role: string): number[] => BUILDINGS.filter((t) => t.faction === faction && t.role === role).flatMap((t) => t.trains.filter((u) => UNITS[u]!.weapon >= 0 && UNITS[u]!.requires.length === 0));
      const list = makes('factory').length > 0 ? makes('factory') : makes('barracks');
      const type = list[w.rng.nextInt(list.length)]!;
      if (base.unitsOf(p) < base.unitCap && w.addUnit(p, type, x, y) >= 0) {
        unit = type;
        base.players[p]!.built++;
        break;
      }
      base.players[p]!.cScrap += UNITS[type]!.cost * 100;
      break;
    }
    default:
      base.players[p]!.cScrap += CRATES.scrap * 100;
  }
  w.emit(EV_CRATE_OPENED, kind, x, y, p, unit, 0);
}

/** The crates player `viewer`'s side has seen, CRATE_SHOWN values each. */
export function writeCrates(base: Base, viewer: number): Int32Array {
  const w = base.world;
  const out: number[] = [];
  for (let k = 0; k < base.crates.length; k += CRATE_STRIDE) {
    const c = base.crates;
    if (!c[k] || (w.fogOn && !((c[k + 4]! >> w.sideOf[viewer]!) & 1) && !w.sees(viewer, c[k + 1]!, c[k + 2]!))) continue;
    out.push(c[k + 1]!, c[k + 2]!, Math.max(0, c[k + 3]! - w.tick));
  }
  return Int32Array.from(out);
}

/** Computer player p sends its nearest idle ground unit to each crate its side has seen, if one is close enough. */
export function fetchCrates(base: Base, p: number, idle: readonly number[]): number[] {
  const w = base.world;
  const sent: number[] = [];
  const bit = 1 << w.sideOf[p]!;
  for (let k = 0; k < base.crates.length; k += CRATE_STRIDE) {
    if (!base.crates[k] || (w.fogOn && !(base.crates[k + 4]! & bit))) continue;
    const [x, y] = [base.crates[k + 1]!, base.crates[k + 2]!];
    let best = -1;
    let bestD = 60 * F.ONE;
    for (const i of idle) {
      if (w.flies(i) || sent.includes(i)) continue;
      const d = F.distance(w.x[i]!, w.y[i]!, x, y);
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    }
    if (best < 0) continue;
    w.moveUnit(best, x, y);
    sent.push(best);
  }
  return sent;
}

