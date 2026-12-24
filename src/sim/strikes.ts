import type { Base, Building } from './base';
import { strikeBridges } from './bridges';
import { BUILDINGS, COMBAT, ECONOMY, FACTIONS, UNITS, type Strike } from './catalog';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { B_DONE, B_GONE } from './placement';

/**
 * Capstones: each faction's superweapon. The building charges while it has power;
 * its strike then hits a square of tiles anywhere on the map, a few seconds after it
 * is launched. Strikes hurt everyone in the square, the launching player's own too.
 */

/** Strikes under way at once: each player has one Capstone, and a strike is over long before the next is ready. */
export const MAX_STRIKES = 8;
/** Values per strike, in the rules and in a snapshot: the Capstone's building type (0 for none), player, middle x and y (sub-tiles), and the updates at which it hits and ends. */
export const STRIKE_STRIDE = 6;

/** [EV_STRIKE, building type, x, y, player, phase (STRIKE_), building] */
export const EV_STRIKE = 20;
export const STRIKE_CHARGING = 0;
export const STRIKE_READY = 1;
export const STRIKE_LAUNCHED = 2;
export const STRIKE_HIT = 3;

/** A Capstone's full charge: a hundred for each update at full power. */
export const FULL_CHARGE = COMBAT.strikes.chargeTicks * 100;

/** The top-left tile of a strike's square with its middle nearest to (x, y), inside the map. */
export function strikeCorner(strike: Strike, x: number, y: number, width: number, height: number): [number, number] {
  const corner = (v: number, tiles: number): number => Math.max(0, Math.min(tiles - strike.tiles, (v - ((strike.tiles * F.ONE) >> 1) + F.HALF) >> F.FRACTION_BITS));
  return [corner(x, width), corner(y, height)];
}

/** What a player's Capstone charges in an update. */
function chargeRate(base: Base, owner: number): number {
  return (base.lowPower(owner) ? ECONOMY.lowPowerPercent : 100) * base.pace;
}

/** Updates until a Capstone can strike: 0 when it is ready. Short of power it charges at half speed. */
export function strikeWait(base: Base, b: Building): number {
  const rate = chargeRate(base, b.owner);
  return Math.trunc((FULL_CHARGE - b.charge + rate - 1) / rate);
}

/** Capstone `id` strikes the square round (x, y). Returns whether it did. */
export function launchStrike(base: Base, id: number, x: Fixed, y: Fixed): boolean {
  const w = base.world;
  const b = base.buildings[id];
  const strike = b && b.state === B_DONE ? BUILDINGS[b.type]!.strike : null;
  if (!b || !strike || b.charge < FULL_CHARGE) return false;
  const all = base.strikes;
  let k = 0;
  while (k < all.length && all[k]) k += STRIKE_STRIDE;
  if (k >= all.length) return false;
  const [tx, ty] = strikeCorner(strike, x, y, w.map.width, w.map.height);
  const half = (strike.tiles * F.ONE) >> 1;
  const at = w.tick + COMBAT.strikes.delayTicks;
  b.charge = 0;
  all.set([b.type, b.owner, F.fromInt(tx) + half, F.fromInt(ty) + half, at, at + strike.staysTicks], k);
  w.emit(EV_STRIKE, b.type, F.fromInt(tx) + half, F.fromInt(ty) + half, b.owner, STRIKE_LAUNCHED, id);
  return true;
}

/** Runs once an update: Capstones charge, and strikes under way do their work. */
export function updateStrikes(base: Base): void {
  const w = base.world;
  base.buildings.forEach((b, id) => {
    if (b.state !== B_DONE || !BUILDINGS[b.type]!.strike || b.charge >= FULL_CHARGE || base.players[b.owner]!.powerMade === 0) return;
    b.charge = Math.min(FULL_CHARGE, b.charge + chargeRate(base, b.owner));
    if (b.charge === FULL_CHARGE) w.emit(EV_STRIKE, b.type, 0, 0, b.owner, STRIKE_READY, id);
  });
  const all = base.strikes;
  for (let k = 0; k < all.length; k += STRIKE_STRIDE) {
    if (!all[k] || w.tick < all[k + 4]!) continue;
    work(base, k);
    if (w.tick >= all[k + 5]!) all.fill(0, k, k + STRIKE_STRIDE);
  }
}

/** Strike k does what it does in this update: it hits, or what it left there goes on. */
function work(base: Base, k: number): void {
  const w = base.world;
  const [type, by, x, y, at] = base.strikes.subarray(k, k + STRIKE_STRIDE) as unknown as [number, number, number, number, number];
  const s = BUILDINGS[type]!.strike!;
  const half = (s.tiles * F.ONE) >> 1;
  const since = w.tick - at;
  if (since === 0) w.emit(EV_STRIKE, type, x, y, by, STRIKE_HIT, 0);
  const gas = s.kind === 'plume';
  if (since > 0 && s.kind !== 'quake' && !(gas && since % 15 === 0)) return;
  const strikes = since === 0 || gas;
  for (let j = 0; j < w.unitCount; j++) {
    if (!w.alive[j] || w.inside[j]! >= 0 || Math.abs(w.x[j]! - x) > half || Math.abs(w.y[j]! - y) > half) continue;
    // Only the pulse reaches aircraft.
    if (w.flies(j) && s.kind !== 'blackout') continue;
    // Rubble slows everyone who drives over it.
    if (s.kind === 'quake') w.slowed[j] = Math.max(w.slowed[j]!, w.tick + 2);
    if (s.kind === 'blackout' && UNITS[w.utype[j]!]!.look !== 'infantry') w.off[j] = Math.max(w.off[j]!, w.tick + s.offTicks);
    if (!strikes) continue;
    const soldier = UNITS[w.utype[j]!]!.look === 'infantry';
    const faction = UNITS[w.utype[j]!]!.faction;
    const masked = gas && soldier && faction >= 0 && FACTIONS[faction]!.masked === 1;
    if (!masked) w.strikeUnit(j, soldier ? s.infantry : s.vehicles, by);
    if (gas && w.alive[j]) w.corroded[j] = w.tick + COMBAT.corrode.ticks;
  }
  if (!strikes) return;
  const [x0, y0, x1, y1] = [x - half, y - half, x + half, y + half];
  for (let id = 0; id < base.buildings.length; id++) {
    const b = base.buildings[id]!;
    if (!covers(b, x0, y0, x1, y1)) continue;
    if (s.kind === 'blackout' && (BUILDINGS[b.type]!.role === 'defense' || BUILDINGS[b.type]!.role === 'power')) b.off = Math.max(b.off, w.tick + s.offTicks);
    base.strikeBuilding(id, s.structure, by);
    if (gas && b.hp > 0) b.corroded = w.tick + COMBAT.corrode.ticks;
  }
  if (since === 0) strikeBridges(base, x0, y0, x1, y1, s.structure, by);
  if (s.kind === 'blackout') base.updatePower();
}

/** Whether a standing building has a tile in the square from (x0, y0) to (x1, y1). */
function covers(b: Building, x0: Fixed, y0: Fixed, x1: Fixed, y1: Fixed): boolean {
  if (b.state === B_GONE) return false;
  const t = BUILDINGS[b.type]!;
  return F.fromInt(b.tx) < x1 && F.fromInt(b.tx + t.w) > x0 && F.fromInt(b.ty) < y1 && F.fromInt(b.ty + t.h) > y0;
}

/** Where computer player `p` strikes with what it knows: the square with the most in it that it wants gone, or null when nothing is worth it. */
export function bestStrike(base: Base, p: number, s: Strike): [Fixed, Fixed] | null {
  const w = base.world;
  const half = (s.tiles * F.ONE) >> 1;
  /** An HQ costs nothing, but losing it loses the match. */
  const worth = (b: Building): number => BUILDINGS[b.type]!.role === 'tech' ? 0 : BUILDINGS[b.type]!.cost || COMBAT.strikes.hqWorth;
  const seen = base.buildings.filter((b, id) => b.state === B_DONE && (!w.foes(b.owner, p) || BUILDINGS[b.type]!.role === 'hq' || base.known(id, p)));
  let best: [Fixed, Fixed] | null = null;
  let most = COMBAT.strikes.leastWorth;
  for (const b of seen) {
    if (!w.foes(b.owner, p) || BUILDINGS[b.type]!.role === 'wall') continue;
    const t = BUILDINGS[b.type]!;
    const [tx, ty] = strikeCorner(s, F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty) + ((t.h * F.ONE) >> 1), w.map.width, w.map.height);
    const [x, y] = [F.fromInt(tx) + half, F.fromInt(ty) + half];
    let sum = 0;
    for (const c of seen) if (covers(c, x - half, y - half, x + half, y + half)) sum += w.foes(c.owner, p) ? worth(c) : -2 * worth(c);
    if (sum > most) {
      most = sum;
      best = [x, y];
    }
  }
  return best;
}

/** The strikes under way, STRIKE_STRIDE values each. Everybody sees them. */
export function writeStrikes(base: Base): Int32Array {
  const out: number[] = [];
  for (let k = 0; k < base.strikes.length; k += STRIKE_STRIDE) if (base.strikes[k]) out.push(...base.strikes.subarray(k, k + STRIKE_STRIDE));
  return Int32Array.from(out);
}
