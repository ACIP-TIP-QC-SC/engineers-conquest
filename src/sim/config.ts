import raw from '../../data/stress-test.json';

import type { Ground } from './terrain';

/** Stress-test values from data/stress-test.json. Every number must be whole. */

export type Rect = readonly [x: number, y: number, w: number, h: number];

export interface StressConfig {
  map: { tiles: number; spawns: readonly [Rect, Rect, ...Rect[]]; goalArea: Rect; rocks: readonly Rect[]; ground?: Ground };
  tank: {
    radius: number;
    speed: number;
    hullTurnRate: number;
    turretTurnRate: number;
    barrelLength: number;
    range: number;
    aimTolerance: number;
    targetScanTicks: number;
    reloadTicks: number;
    reloadJitterTicks: number;
    shellSpeed: number;
    hitRadius: number;
    hp: number;
    damage: number;
    respawnTicks: number;
  };
  squad: { size: number; arriveRadius: number; retargetMinTicks: number; retargetMaxTicks: number };
  /** The match values replace the other two in a match. */
  pathfinding: { cacheSize: number; buildsPerTick: number; matchCacheSize: number; matchBuildsPerTick: number };
  orders: {
    /** How far a guarding unit chases from the spot it guards. */
    guardRadius: number;
    /** How far a guarding unit may drift before it drives back. */
    guardReturnRadius: number;
    /** How close counts as arrived. */
    arriveRadius: number;
    /** Within this distance, a unit that stops getting closer counts as arrived. */
    stuckRadius: number;
    stuckTicks: number;
    scatterDistance: number;
    /** Gap between units when a group arrives together. */
    formationSpacing: number;
    /** Closer than this, units drive straight at a spot instead of using a flow field. */
    directSteerDistance: number;
    /** Updates with hardly any movement before a blocked unit sidesteps. */
    blockedTicks: number;
    /** How long the sidestep lasts, in updates. */
    dodgeTicks: number;
    /** How far right of its route a sidestepping unit turns (4,096 a turn). */
    dodgeAngle: number;
    /** How far a group's leader point moves each update (a little under tank speed, so units keep up). */
    groupSpeed: number;
    /** A member farther than this from its place holds the group up. */
    groupLagDistance: number;
    /** After waiting this long for stragglers, a group goes on slowly. */
    groupWaitTicks: number;
    /** Units farther apart than this, and more for a big army, move as groups of their own. */
    groupReach: number;
    /** Room a group of soldiers keeps from rock (vehicles keep the tank's radius). */
    soldierRadius: number;
    /** A straight line counts as clear when rock is at least this far from it. */
    soldierClearance: number;
    wideClearance: number;
    /** How often the tiles where units stand still are noted. */
    parkedTicks: number;
    /** A route is planned again after this long if units have parked elsewhere since. */
    rerouteTicks: number;
  };
}

function checkWhole(value: unknown, path: string): void {
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) throw new Error(`${path} must be a whole number`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => checkWhole(v, `${path}[${i}]`));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) checkWhole(v, `${path}.${k}`);
  }
}

checkWhole(raw, 'stress-test');
export const CONFIG = raw as unknown as StressConfig;
