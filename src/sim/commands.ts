/**
 * Orders the player gives, as plain whole numbers. The screen sends them to
 * the rules worker, which applies each one at the start of the next rules
 * update and records the update number, so a match can be replayed exactly.
 * Positions are sub-tiles (1,024 per tile).
 */

/** Go to a spot. `mode` says how to behave on the way. */
export const CMD_MOVE = 1;
/** Clear every order: stand still and fire at what comes into range. */
export const CMD_STOP = 2;
/** Hold this spot, chase enemies that come near, then come back. */
export const CMD_GUARD = 3;
/** Spread out from where the units stand. */
export const CMD_SCATTER = 4;
/** Attack one unit. Given one of your own units, escort it instead. */
export const CMD_ATTACK = 5;
/** Fire at a spot, whatever is there. */
export const CMD_FORCE_FIRE = 6;
/** Visit a list of spots in order, optionally looping (patrol). */
export const CMD_WAYPOINTS = 7;

/** Match mode: place a building (`building` type, top-left tile `x`, `y`). It starts going up at once. */
export const CMD_BUILD = 8;
/** Match mode: send harvesters to salvage field `target`. */
export const CMD_HARVEST = 9;
/** Match mode: add `count` (1 when left out) of unit type `unit` to the queue of building `target`. */
export const CMD_QUEUE = 10;
/** Match mode: take `count` (1 when left out) of unit type `unit` off the queue of building `target`; what an unfinished one cost so far comes back. */
export const CMD_DEQUEUE = 11;
/** Match mode: new units from building `target` drive to `x`, `y`. */
export const CMD_RALLY = 12;
/** Match mode: sell building `target` (half its cost back; a site not finished gives back all it took). */
export const CMD_SELL = 13;
/**
 * Match mode: a line of wall segments of type `building` from tile (`x`, `y`)
 * towards tile (`x2`, `y2`), straight along the longer direction.
 */
export const CMD_BUILD_WALL = 14;
/** Match mode: repair building `target` until it has all its hit points back. */
export const CMD_REPAIR = 15;

/**
 * Match mode: the units use their ability. Soldiers dig in (or get up again when
 * all of them are dug in), Demolition Crews go for the nearest enemy building,
 * mechs go into Overdrive, Stim Runners run faster, Fume Carriers leave a gas trail.
 */
export const CMD_ABILITY = 16;
/** Match mode: soldiers go inside building `target`, as many as fit; or one Engineer into a tech building that is nobody's. */
export const CMD_GARRISON = 17;
/** Match mode: everyone inside building `target` comes out. */
export const CMD_UNLOAD = 18;
/** Match mode: pause (`on` 1) or carry on with (`on` 0) the construction or repair of building `target`. */
export const CMD_PAUSE = 19;
/** Match mode: stop repairing building `target`; what was mended stays. */
export const CMD_CANCEL_REPAIR = 20;
/** Match mode: soldiers climb into the player's carrier `target` (a unit), as many as fit. */
export const CMD_BOARD = 21;
/** Match mode: the soldiers in these carriers get out. */
export const CMD_GET_OUT = 22;
/** Match mode: building `target` researches upgrade `upgrade` (a number in COMBAT.upgrades), or stops what it researches (-1) and gets the Scrap back. */
export const CMD_RESEARCH = 23;
/** Match mode: Engineers go to building `target` of their side and repair it until it is whole. */
export const CMD_MEND = 24;

/** Fire at targets of opportunity while driving. */
export const MOVE_NORMAL = 0;
/** Stop to fight anything met on the way, then carry on. */
export const MOVE_ATTACK = 1;
/** Drive there without stopping or firing. */
export const MOVE_FORCE = 2;

export interface Command {
  kind: number;
  /** Unit IDs the order is for. Units that are not yours or not alive are skipped. */
  units: number[];
  x?: number;
  y?: number;
  /** For CMD_MOVE and CMD_WAYPOINTS: MOVE_NORMAL, MOVE_ATTACK or MOVE_FORCE. */
  mode?: number;
  /** For CMD_MOVE: 1 to guard the spot on arrival (move and guard). */
  thenGuard?: number;
  /**
   * For CMD_ATTACK: the unit to attack or escort. For CMD_HARVEST: a field. For
   * CMD_QUEUE, CMD_DEQUEUE, CMD_RALLY, CMD_SELL, CMD_REPAIR, CMD_GARRISON, CMD_UNLOAD, CMD_MEND,
   * CMD_PAUSE and CMD_CANCEL_REPAIR: a building. For CMD_BOARD: one of the player's carriers.
   */
  target?: number;
  /** For CMD_WAYPOINTS: x, y pairs. */
  points?: number[];
  /** For CMD_WAYPOINTS: 1 to loop back to the first spot (patrol). */
  loop?: number;
  /** For CMD_BUILD and CMD_BUILD_WALL: building type (index in the catalog). */
  building?: number;
  /** For CMD_QUEUE and CMD_DEQUEUE: unit type (index in the catalog). */
  unit?: number;
  /** For CMD_PAUSE: 1 to pause, 0 to carry on. */
  on?: number;
  /** For CMD_RESEARCH: which upgrade, or -1 to stop. */
  upgrade?: number;
  /** For CMD_QUEUE and CMD_DEQUEUE: how many. */
  count?: number;
  /** For CMD_BUILD_WALL: the far end of the line, in tiles. */
  x2?: number;
  y2?: number;
}

/** A command stamped with the rules update it was applied at, for replays. */
export interface LoggedCommand {
  tick: number;
  command: Command;
}

/** What a unit is doing, as reported in each snapshot. */
export const ORDER_IDLE = 0;
export const ORDER_MOVE = 1;
export const ORDER_ATTACK_MOVE = 2;
export const ORDER_FORCE_MOVE = 3;
export const ORDER_GUARD = 4;
export const ORDER_ATTACK = 5;
export const ORDER_FORCE_FIRE = 6;
/** Units that follow the computer's squads rather than the player's orders. */
export const ORDER_AI = 7;
// 8 was building work, until buildings went up by themselves (0.8.0).
/** Working a salvage field and taking Scrap to a refinery. */
export const ORDER_HARVEST = 9;
/** On the way into a building that takes a garrison, or into a carrier. */
export const ORDER_ENTER = 10;
/** An Engineer repairing a building, or on its way there. */
export const ORDER_MEND = 11;
