import { BUILDINGS, ECONOMY, FACTIONS, UNITS, type FieldDef } from './catalog';
import { NO_BUILD_BRIDGE, NO_BUILD_SLOPE } from './terrain';

/**
 * Where a building may go. Pure functions over plain numbers, used by the rules
 * to accept or refuse a placement and by the screen to colour the see-through
 * building green or red, so the two always agree.
 */

export const PLACE_OK = 0;
export const PLACE_OFF_MAP = 1;
export const PLACE_BLOCKED = 2;
export const PLACE_ON_FIELD = 3;
export const PLACE_TOO_FAR = 4;
export const PLACE_LOCKED = 5;
export const PLACE_LIMIT = 6;
export const PLACE_NOT_BUILDABLE = 7;
/** On a cliff or a ramp. */
export const PLACE_SLOPE = 10;
export const PLACE_BRIDGE = 11;
/** A Sky Crane's Pillbox, and its load. */
export const PLACE_NO_SCRAP = 12;
export const PLACE_NO_LANDING = 13;
/** Where a Tunnel Boring Machine or an Apex Mutant may come out. */
export const PLACE_UNEXPLORED = 14;
export const PLACE_NO_GROUND = 15;
/** Your HQ is gone and you fight on. */
export const PLACE_NO_HQ = 16;
/** Not a placement rule: the footprint is cut off from the rest of the map. */
export const PLACE_UNREACHABLE = 9;

export const PLACE_MESSAGES: Record<number, string> = {
  [PLACE_OFF_MAP]: 'Too close to the map edge',
  [PLACE_BLOCKED]: 'Something is in the way',
  [PLACE_ON_FIELD]: 'Not on a salvage field',
  [PLACE_TOO_FAR]: 'Too far from your base',
  [PLACE_LOCKED]: 'Needs another building first',
  [PLACE_LIMIT]: 'You have the most allowed',
  [PLACE_NOT_BUILDABLE]: 'Cannot be built',
  [PLACE_SLOPE]: 'Not on a cliff or a ramp',
  [PLACE_BRIDGE]: 'Not on a bridge',
  [PLACE_NO_SCRAP]: 'Not enough Scrap',
  [PLACE_NO_LANDING]: 'No ground here to set the load down',
  [PLACE_UNEXPLORED]: 'Only where you have explored',
  [PLACE_NO_GROUND]: 'No ground there to come out on',
  [PLACE_NO_HQ]: 'You need an HQ to build',
  [PLACE_UNREACHABLE]: 'That spot is walled off',
};

/** Building state: removed, going up, finished. */
export const B_GONE = 0;
export const B_RISING = 2;
export const B_DONE = 3;

/** What placement needs to know about one building. */
export interface PlacedBuilding {
  type: number;
  owner: number;
  tx: number;
  ty: number;
  state: number;
}

export interface PlaceWorld {
  width: number;
  height: number;
  /** 0 where the ground takes a building, else why not (NO_BUILD_ values, terrain.ts). */
  noBuild: Uint8Array;
  buildings: readonly PlacedBuilding[];
  fields: readonly FieldDef[];
  /** 0 in a match without Capstones. */
  capstones?: number;
  /** 0 when players without an HQ fight on: they can't put up anything new. */
  instant?: number;
  /** The side of each player, where they may build next to their allies' buildings. */
  allies?: readonly number[] | undefined;
}

/** Whether `owner`'s HQ stands. */
export function hasHq(w: Pick<PlaceWorld, 'buildings'>, owner: number): boolean {
  return w.buildings.some((b) => b.owner === owner && b.state === B_DONE && BUILDINGS[b.type]!.role === 'hq');
}

/** Why `owner` (playing `faction`) may not start building `type` now: PLACE_OK, PLACE_LOCKED, PLACE_LIMIT, PLACE_NO_HQ or PLACE_NOT_BUILDABLE. */
export function lockReason(w: PlaceWorld, owner: number, faction: number, type: number): number {
  const t = BUILDINGS[type];
  if (!t || t.faction !== faction || t.cost <= 0 || t.role === 'hq' || (t.role === 'capstone' && w.capstones === 0)) return PLACE_NOT_BUILDABLE;
  if (w.instant === 0 && !hasHq(w, owner)) return PLACE_NO_HQ;
  for (const need of t.requires) {
    if (!w.buildings.some((b) => b.owner === owner && b.type === need && b.state === B_DONE)) return PLACE_LOCKED;
  }
  if (t.max > 0) {
    let n = 0;
    for (const b of w.buildings) if (b.owner === owner && b.type === type && b.state !== B_GONE) n++;
    if (n >= t.max) return PLACE_LIMIT;
  }
  return PLACE_OK;
}

/** The first building `owner` still needs before unit type `u` can be ordered, or -1. */
export function unitNeeds(w: Pick<PlaceWorld, 'buildings'>, owner: number, u: number): number {
  return UNITS[u]!.requires.find((need) => !w.buildings.some((b) => b.owner === owner && b.type === need && b.state === B_DONE)) ?? -1;
}

/** Gap in whole tiles between two rectangles (0 when they touch or overlap). */
function gap(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): number {
  const gx = Math.max(0, bx - (ax + aw), ax - (bx + bw));
  const gy = Math.max(0, by - (ay + ah), ay - (by + bh));
  return Math.max(gx, gy);
}

/** Whether `owner` may place `type` with its top-left tile at (tx, ty). PLACE_OK or a reason. */
export function canPlace(w: PlaceWorld, owner: number, faction: number, type: number, tx: number, ty: number): number {
  const lock = lockReason(w, owner, faction, type);
  if (lock !== PLACE_OK) return lock;
  const site = siteReason(w, owner, type, tx, ty);
  if (site !== PLACE_OK) return site;
  const t = BUILDINGS[type]!;
  const formwork = FACTIONS[faction]?.formwork === 1 && (t.role === 'defense' || t.role === 'wall');
  const reach = formwork ? ECONOMY.formworkRadius : ECONOMY.buildRadius;
  let near = false;
  for (const b of w.buildings) {
    if (b.state === B_GONE || (b.owner !== owner && !(w.allies && w.allies[b.owner] === w.allies[owner]))) continue;
    const bt = BUILDINGS[b.type]!;
    // A tech building doesn't widen the base.
    if (bt.role === 'tech') continue;
    if (gap(tx, ty, t.w, t.h, b.tx, b.ty, bt.w, bt.h) <= reach) {
      near = true;
      break;
    }
  }
  return near ? PLACE_OK : PLACE_TOO_FAR;
}

/** Whether the ground at (tx, ty) takes a building of `owner`, wherever its base is: PLACE_OK or a reason. */
export function siteReason(w: PlaceWorld, owner: number, type: number, tx: number, ty: number): number {
  const t = BUILDINGS[type]!;
  // Keep a one-tile lane along the map edge.
  if (tx < 1 || ty < 1 || tx + t.w > w.width - 1 || ty + t.h > w.height - 1) return PLACE_OFF_MAP;
  for (let y = ty; y < ty + t.h; y++) {
    for (let x = tx; x < tx + t.w; x++) {
      const no = w.noBuild[y * w.width + x];
      if (no) return no === NO_BUILD_SLOPE ? PLACE_SLOPE : no === NO_BUILD_BRIDGE ? PLACE_BRIDGE : PLACE_BLOCKED;
    }
  }
  for (const b of w.buildings) {
    if (b.state === B_GONE) continue;
    const bt = BUILDINGS[b.type]!;
    if (overlaps(tx, ty, t.w, t.h, b.tx, b.ty, bt.w, bt.h) && !thickens(b, owner, type)) return PLACE_BLOCKED;
  }
  for (const f of w.fields) {
    // Closest point of the footprint to the field's centre tile.
    const cx = Math.max(tx, Math.min(f.x, tx + t.w - 1));
    const cy = Math.max(ty, Math.min(f.y, ty + t.h - 1));
    const dx = cx - f.x;
    const dy = cy - f.y;
    if (dx * dx + dy * dy <= (f.radius + 1) * (f.radius + 1)) return PLACE_ON_FIELD;
  }
  return PLACE_OK;
}

/** Whether a wall of type `type` may be drawn over `b` to thicken it. */
export function thickens(b: PlacedBuilding, owner: number, type: number): boolean {
  return b.owner === owner && b.state === B_DONE && b.type === BUILDINGS[type]!.replaces;
}

function overlaps(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
}
