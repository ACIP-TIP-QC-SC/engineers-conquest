import type { Base } from './base';
import { ARMOR_STRUCTURE, COMBAT, type MapDef, type Weapon } from './catalog';
import type { Rect } from './config';
import { ORDER_FORCE_FIRE, ORDER_HARVEST } from './commands';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { BRIDGE, WATER, allRects } from './terrain';
import { World } from './world';

/**
 * Bridges that can be destroyed (MatchSetup.bridges). Only Force fire and Capstone strikes hurt
 * them, and they stand a lot of it. One that falls takes what stands on it along, and its
 * tiles are water from then on.
 */

/** [EV_BRIDGE, bridge, x, y, player who brought it down, 0, 0]. Everybody hears of it: the map changes for all. */
export const EV_BRIDGE = 32;

/** The bridges of a map, in the order the rules number them. */
export function bridgesOf(map: MapDef): Rect[] {
  return allRects(map.shapes, map.shapes.bridges);
}

/** Which bridge the tile (tx, ty) belongs to, or -1. */
export function bridgeAt(list: readonly Rect[], tx: number, ty: number): number {
  return list.findIndex(([x, y, w, h]) => tx >= x && tx < x + w && ty >= y && ty < y + h);
}

/** A shot of `weapon` landed at (x, y), where no building stands: if a bridge is there, it is damaged. */
export function hitBridge(base: Base, x: Fixed, y: Fixed, weapon: Weapon, by: number, percent: number): void {
  const map = base.world.map;
  if (map.ground.kind[map.cellAt(x, y)] !== BRIDGE) return;
  const p = World.hitPercent(weapon, ARMOR_STRUCTURE);
  if (p > 0) hurtBridge(base, bridgeAt(base.bridges, x >> F.FRACTION_BITS, y >> F.FRACTION_BITS), Math.max(1, Math.trunc((weapon.damage * p * percent) / 10_000)), by);
}

export function hurtBridge(base: Base, k: number, dmg: number, by: number): void {
  const hp = base.bridgeHp;
  if (k < 0 || !hp[k]) return;
  hp[k] = Math.max(0, hp[k]! - dmg);
  if (hp[k] === 0) fall(base, k, by);
}

/** The square from (x0, y0) to (x1, y1) was hit by a Capstone: the bridges in it too. */
export function strikeBridges(base: Base, x0: Fixed, y0: Fixed, x1: Fixed, y1: Fixed, dmg: number, by: number): void {
  base.bridges.forEach(([x, y, w, h], k) => {
    if (F.fromInt(x) < x1 && F.fromInt(x + w) > x0 && F.fromInt(y) < y1 && F.fromInt(y + h) > y0) hurtBridge(base, k, dmg, by);
  });
}

/** Turns bridge k's tiles into water. */
function sink(base: Base, k: number, each?: (cell: number) => void): void {
  const { ground, width } = base.world.map;
  const [x, y, w, h] = base.bridges[k]!;
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      const c = ty * width + tx;
      if (ground.kind[c] !== BRIDGE) continue;
      ground.kind[c] = WATER;
      ground.rock[c] = 1;
      each?.(c);
    }
  }
  base.world.splitMap();
}

function fall(base: Base, k: number, by: number): void {
  const w = base.world;
  const cells = new Set<number>();
  sink(base, k, (c) => {
    cells.add(c);
    w.map.blocked[c] = 1;
  });
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i] || w.inside[i]! >= 0) continue;
    if (!w.flies(i) && cells.has(w.map.cellAt(w.x[i]!, w.y[i]!))) w.kill(i, by, -1);
  }
  w.clearWrecks(cells);
  base.mapChanged();
  for (let i = 0; i < w.unitCount; i++) {
    if (!w.alive[i]) continue;
    // Harvesters look for a way anew, and nobody goes on firing at what is gone.
    if (w.order[i] === ORDER_HARVEST) base.startHarvest(i, base.hField[i]!);
    else if (w.order[i] === ORDER_FORCE_FIRE && w.firesInto(i, cells)) w.resetOrder(i);
  }
  const [x, y, tw, th] = base.bridges[k]!;
  w.emit(EV_BRIDGE, k, F.fromInt(x) + ((tw * F.ONE) >> 1), F.fromInt(y) + ((th * F.ONE) >> 1), by, 0, 0);
}

/** After a save was loaded: the bridges that had fallen are gone again. */
export function sinkFallen(base: Base): void {
  base.bridges.forEach((_, k) => {
    if (!base.bridgeHp[k]) sink(base, k);
  });
}

/** Full health of every bridge. */
export const BRIDGE_HP = COMBAT.bridgeHp;
