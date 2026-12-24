import * as A from './angle';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { CONFIG } from './config';
import type { Rect, StressConfig } from './config';
import { DIR_GOAL, DIR_NONE, DIR_X, DIR_Y, FlowFieldCache, NONE_PARKED } from './flowfield';
import type { FlowField, SavedRoute } from './flowfield';
import { AIR, HAUL, SMALL, TileMap, WIDE } from './map';
import { Rng } from './rng';
import { PLACE_NO_GROUND, PLACE_UNEXPLORED } from './placement';
import { Base, EV_ARC, EV_BUILDING_LOST, EV_BUILT, EV_OCCUPIED, EV_REFUSED, EV_RESEARCHED, EV_SALVAGED, EV_SOLD, EV_UNIT_READY, isVehicle, type BaseSave } from './base';
import { pack, unpack, type Packed } from './save';
import { CRATES, EV_CRATE, EV_CRATE_OPENED, PERK_ARMOR, PERK_FIRE, PERK_SPEED } from './crates';
import { UPGRADE_ARMOR, UPGRADE_FIRE, UPGRADE_SPEED, ARMOR_AIR, ARMOR_INFANTRY, ARMOR_LIGHT, ARMOR_STRUCTURE, COMBAT, DMG_BALLISTIC, FACTIONS, MAPS, MAX_PLAYERS, RANK_ELITE, UNITS, WEAPONS, fullHp, type MapDef, type Weapon } from './catalog';
import { FOG_CLEAR, FOG_SEEN, FOG_UNSEEN, reveal } from './fog';
import { ROUGH, flatGround } from './terrain';
import { BucketGrid } from './spatial';
import {
  CMD_ABILITY,
  CMD_ATTACK,
  CMD_BUILD,
  CMD_FORCE_FIRE,
  CMD_GARRISON,
  CMD_GET_OUT,
  CMD_MEND,
  CMD_GUARD,
  CMD_MOVE,
  CMD_PAUSE,
  CMD_REPAIR,
  CMD_SCATTER,
  CMD_STOP,
  CMD_UNLOAD,
  CMD_WAYPOINTS,
  MOVE_ATTACK,
  MOVE_NORMAL,
  MOVE_FORCE,
  ORDER_AI,
  ORDER_ATTACK,
  ORDER_ATTACK_MOVE,
  ORDER_ENTER,
  ORDER_MEND,
  ORDER_FORCE_FIRE,
  ORDER_FORCE_MOVE,
  ORDER_GUARD,
  ORDER_HARVEST,
  ORDER_IDLE,
  ORDER_MOVE,
} from './commands';
import type { Command, LoggedCommand } from './commands';

/**
 * Tank battle rules. In stress mode (Phase 1) both teams follow computer
 * squads: they drive along flow fields, push apart from each other and from
 * rock, aim their turrets, fire shells, take damage and come back after a
 * delay so the count stays fixed. In play mode (Phase 2) team 0 obeys the
 * player's commands instead, and team 1 keeps its squads. Stress mode is
 * unchanged by play mode, so its golden checksum still holds.
 *
 * Everything here is whole-number math in a fixed order (unit ID order), so
 * the same seed and unit count always give the same checksum.
 */

export const MAP_TILES = CONFIG.map.tiles;

/** Values per unit in a snapshot written by writeUnits(). */
export const UNIT_STRIDE = 10;
/** Unit snapshot fields. */
export const U_X = 0;
export const U_Y = 1;
export const U_HULL = 2;
export const U_TURRET = 3;
export const U_FLAGS = 4;
export const U_HP = 5;
/** What the unit is doing: one of the ORDER_ values in commands.ts. */
export const U_ORDER = 6;
/** What the unit was told to attack or fire at: a unit, or the unit count plus a building's number; -1 for nothing. */
export const U_AIMS_AT = 7;
// With ORDER_ENTER, it is the building or carrier the soldier is on its way into.
/** Rank in the two lowest bits (0 recruit, 1 Veteran, 2 Elite), then the STATE_ bits. */
export const U_STATE = 8;
/** Updates until the unit's ability can be used again. */
export const U_COOL = 9;
export const STATE_RANK = 3;
export const STATE_DUG = 4;
export const STATE_OVERDRIVE = 8;
/** Inside a building: not on the map, not selectable. */
export const STATE_INSIDE = 16;
/** Mending itself (Field Maintenance). */
export const STATE_MENDING = 32;
export const STATE_CORRODED = 64;
/** Switched off by a pulse: it doesn't move or fire. */
export const STATE_OFF = 128;
/** Has Plated Armor: more full HP. */
export const STATE_PLATED = 256;
/** Slowed by quick-set concrete. */
export const STATE_SLOWED = 512;
/** Under the ground, on its way to where the snapshot says it is. */
export const STATE_BURIED = 1024;
/** Better for good, thanks to a crate. */
export const STATE_PERK = 2048;
/** How many soldiers a carrier holds sits in four state bits from here up (STATE_LOAD), and how many vehicles in the bits above them. */
export const STATE_LOAD_SHIFT = 12;
export const STATE_LOAD = 15;
export const STATE_VEHICLES_SHIFT = 16;
/** Flag bits. */
export const FLAG_ALIVE = 1;
/** Not one of the player's own units: an enemy's or an ally's. */
export const FLAG_TEAM = 2;
/** Whose unit it is (0 to 7) sits in three flag bits from here up. */
export const FLAG_OWNER_SHIFT = 2;
export const FLAG_OWNER_MASK = 7;
/** Unit type (index in the catalog's UNITS) sits in the flag bits from here up. */
export const FLAG_TYPE_SHIFT = 5;

/** Values per event. */
export const EVENT_STRIDE = 7;
/** [EV_FIRED, unit, startX, startY, endX, endY, flightTicks] */
export const EV_FIRED = 1;
/** [EV_DESTROYED, unit, x, y, 0, 0, 0] */
export const EV_DESTROYED = 2;
/** [EV_ATTACKED, unit, x, y, 0, 0, 0]: one of the player's units was hit (play mode). */
export const EV_ATTACKED = 3;
// Events 4 to 10 are the base's (base.ts).
/** [EV_PROMOTED, unit, unit type, team, rank, 0, 0] */
export const EV_PROMOTED = 11;
// 12 and 13 are the base's.
/** [EV_PULSE, unit, x, y, radius, 0, 0]: an EMP Van's pulse. */
export const EV_PULSE = 14;
/** [EV_PATCH, unit, x, y, building x, building y, 0]: a Concrete Pumper patches a building. */
export const EV_PATCH = 15;

/** [EV_BURROW, unit, x, y, 0 going down, 1 the ground shakes, 2 coming up, player, 0]: a Tunnel Boring Machine. */
export const EV_BURROW = 18;
/** [EV_LEAP, unit, x, y, landing x, landing y, ticks]: an Apex Mutant. */
export const EV_LEAP = 19;

/** In `inside`: under the ground (Tunnel Boring Machine). */
export const BURIED = 1 << 21;
/** In `inside`: aboard unit `inside - ABOARD` rather than in a building. */
export const ABOARD = 1 << 20;

/** Most wrecks lying about at once; a new one takes the oldest one's place. */
const MAX_WRECKS = 200;
/** Values per wreck, in the rules and in a snapshot: x, y, unit type, the update until which it lies there, and the Scrap in it. */
export const WRECK_STRIDE = 5;

/** Values per gassed tile in a snapshot: the tile's number, and the updates until the gas is gone. */
export const GAS_STRIDE = 2;

/** The player's team in play mode. */
export const PLAYER_TEAM = 0;

export type WorldMode = 'stress' | 'play' | 'match';

/** How a match starts (match mode). */
export interface MatchSetup {
  /** 'base': bases and economy; 'lab': a Battle lab fight between two armies. */
  kind: 'base' | 'lab';
  /** Index in the catalog's MAPS. */
  map: number;
  /** 1 when the computer side plays: the scripted opponent's waves, or the lab army attacking. */
  opponent: number;
  /** Lab only: each side's army as [unit type, count] pairs. */
  armies: [[number, number][], [number, number][]];
  /**
   * The side each player is on, the player's own (0) first: [0, 1, 1, 0] for two against two,
   * [0, 1, 2, 3] for all against all. Players on one side are allies: they share what they
   * see and don't hurt each other. Left out: two players, [0, 1].
   */
  sides?: number[];
  /** Who plays each player: 0 for a person, or the computer's level from 1 (Easy) to 4 (Expert). Left out in matches from before 0.22.0, with the simple opponent they had. */
  levels?: number[];
  /** Which start of the map (index in its `hq`) each player has. Left out: player p is on start p. */
  starts?: number[];
  /** Each player's colour, a number in the screen's PALETTE; the rules don't look at it. */
  colours?: number[];
  /** 0 for a match without Capstones. Left out: with them. */
  capstones?: number;
  /** The Scrap each player starts with. Left out: ECONOMY.startScrap. */
  credits?: number;
  /** How fast the clock runs, in percent. The rules don't look at it: the worker does. Left out: 100. */
  speed?: number;
  /** 1 for a short game: building, training, research, income and Capstones go twice as fast. */
  short?: number;
  /** 1 for supply crates (crates.ts). */
  crates?: number;
  /** 1 when bridges can be destroyed (bridges.ts). */
  bridges?: number;
  /** 1 when players may build next to their allies' buildings too. */
  allyBuild?: number;
  /** 0 when a player without an HQ fights on until all their buildings but walls are gone; they can't put up new ones. Left out: losing the HQ loses. */
  instant?: number;
  /** 1 for fog of war, 0 for none. Left out: on in a base match, off in the Battle lab. */
  fog?: number;
}

export function defaultSetup(): MatchSetup {
  return { kind: 'base', map: 0, opponent: 1, armies: [[], []], fog: 1 };
}

/** Rules values for a match: the stress-test numbers with the map's ground. */
export function matchConfig(base: StressConfig = CONFIG, map: MapDef = MAPS[0]!): StressConfig {
  return {
    ...base,
    pathfinding: {
      ...base.pathfinding,
      cacheSize: base.pathfinding.matchCacheSize,
      buildsPerTick: base.pathfinding.matchBuildsPerTick,
    },
    map: {
      tiles: Math.max(map.width, map.height),
      spawns: map.starts,
      goalArea: [0, 0, map.width, map.height],
      rocks: [],
      ground: map.ground,
    },
  };
}

const BUCKET_TILES_LOG2 = 2; // 4 x 4 tile buckets
/** Farther than any unit gets from its bucket before the units are sorted into buckets again (sub-tiles). */
const DRIFT = 2 * F.ONE;
/** More than there are ever groups at once. */
const CALL_GROUPS = 1 << 16;
/** Numbers kept for each unit in World.places.from. */
const PLACE_FROM = 6;
/** The largest radius of any unit. */
const WIDEST = Math.max(CONFIG.tank.radius, ...UNITS.map((u) => u.radius));

interface Squad {
  team: number;
  goal: number;
  field: FlowField | null;
  pendingGoal: number;
  retargetAt: number;
}

/** Units moving together in formation behind a leader point (see startGroup). */
/** In `thenGuard`: the unit guards its spot of its own accord. */
const GUARD_AUTO = 2;

/** How long a unit keeps stepping closer after a friend behind it asked for room. */
const PRESS_TICKS = 15;

/** A unit called to a fight goes this much further (sub-tiles) for each friend already after a target. */
const CROWD_DETOUR = 384;

/** Fights are counted in squares of this size (sub-tiles, as a power of two: 16 tiles). */
const NEED_SHIFT = 14;

interface MoveGroup {
  members: number[];
  /** Size class of the group's route: WIDE when any member is. */
  cls: number;
  /** The stops as ordered, before they were moved onto ground the group can reach. */
  want: number[];
  /** Stops as x, y pairs, on ground the group can reach. */
  stops: number[];
  /** The stop the leader point is heading for. */
  index: number;
  /** 1 to go back to the first stop after the last (patrol). */
  loop: number;
  /** The leader point. */
  ax: Fixed;
  ay: Fixed;
  /** 1 once the leader point has reached the last stop. */
  done: number;
  /** How far the leader point moved this update. */
  speed: number;
  /** Updates spent waiting for stragglers. */
  waited: number;
  /** The way the leader point has been heading lately (1,024 is a full step), 0, 0 at the start. */
  hx: number;
  hy: number;
}

/** Everything needed to carry on a match exactly where it was (see saveState). */
export interface WorldSave {
  /** Save format; a save in another format is refused. */
  format: number;
  seed: number;
  mode: WorldMode;
  count: number;
  factions: number[];
  tick: number;
  /** Checksum at the moment of saving: the reload check compares against it. */
  checksum: number;
  world: Packed;
  rng: number;
  /** Cached routes, and the parked tiles they avoid (the first list is the latest one). */
  routes: { routes: SavedRoute[]; parked: number[][]; builds: number }[];
  squads: { team: number; goal: number; field: number; pendingGoal: number; retargetAt: number }[];
  moveGroups: (MoveGroup | null)[];
  commandEvents: number[];
  base: BaseSave | null;
  setup: MatchSetup;
}

export const SAVE_FORMAT = 5;

/** World fields that saveState handles itself, or that never change or are rebuilt each update. */
const WORLD_SKIP = new Set([
  'sides',
  'cells',
  'looked',
  'looks',
  'config',
  'map',
  'fields',
  'grid',
  'base',
  'rng',
  'events',
  'eventCount',
  'commandLog',
  'mode',
  'count',
  'seed',
  'factions',
  'squads',
  'moveGroups',
  'commandEvents',
  'setup',
  'parked',
  'parkedMap',
  'onMap',
  'rolling',
  'pulledIn',
  'outX',
  'outY',
]);

export class World {
  tick = 0;
  /** The seed and sides the world was made with. */
  readonly seed: number;
  readonly factions: number[];
  readonly rng: Rng;
  readonly map: TileMap;
  readonly count: number;
  /** Tiles on the map. */
  private readonly cells: number;
  readonly config: StressConfig;
  readonly mode: WorldMode;
  readonly setup: MatchSetup;

  // Per-unit state (structure of arrays).
  readonly x: Int32Array;
  readonly y: Int32Array;
  readonly hull: Int32Array;
  readonly turret: Int32Array;
  readonly hp: Int32Array;
  readonly alive: Uint8Array;
  readonly team: Uint8Array;
  readonly squadOf: Int32Array;
  readonly target: Int32Array;
  readonly reload: Int32Array;
  readonly respawn: Int32Array;
  /** Unit type, an index in the catalog's UNITS (0, the test tank, outside a match). */
  readonly utype: Uint8Array;
  /** Base and economy rules, in match mode only. */
  readonly base: Base | null = null;
  private readonly pushX: Int32Array;
  private readonly pushY: Int32Array;
  /** Each unit's size for pushing apart and for rock, in sub-tiles. */
  readonly radius: Int32Array;
  /** Match mode: the enemy unit that last hit each unit, or -1 (an idle unit fires back). */
  private readonly hitBy: Int32Array;

  // Battle systems (match mode).
  /** What each unit has destroyed, in Scrap, and the rank that earned it. */
  readonly worth: Int32Array;
  readonly rank: Uint8Array;
  /** 1 while dug in. */
  readonly dug: Uint8Array;
  /** Updates of Overdrive, Stim or gas trail left, and until the ability can be used again. */
  readonly drive: Int32Array;
  readonly cool: Int32Array;
  /** The update at which each unit last fired or took damage. */
  readonly fought: Int32Array;
  /** The building each unit is inside, or ABOARD plus the carrier it is in, BURIED, or -1. */
  readonly inside: Int32Array;
  /** The update until which each unit is corroded and takes more damage. */
  readonly corroded: Int32Array;
  /** The update until which a pulse keeps each unit switched off. */
  readonly off: Int32Array;
  /** Updates a Crop Duster still flies straight on after passing over its target. */
  readonly pass: Int16Array;
  /** Where a leaping unit comes down. */
  private readonly landX: Int32Array;
  private readonly landY: Int32Array;
  /** The target and reload of each unit's second weapon. */
  private readonly target2: Int32Array;
  private readonly reload2: Int32Array;
  /** The update until which each unit is slowed. */
  readonly slowed: Int32Array;
  /** What crates gave each unit for good: PERK_ bits (crates.ts). */
  readonly perk: Uint8Array;
  /** WRECK_STRIDE values per wreck; one with no Scrap in it is gone. */
  readonly wrecks = new Int32Array(MAX_WRECKS * WRECK_STRIDE);
  private wreckNext = 0;
  /** Gas: the update until which each side's gas lies on each tile (side 0's tiles first), 0 for none. */
  readonly gas: Int32Array;
  /** The places in `gas` that aren't 0. Not saved: read off `gas` again. */
  private gasTiles: number[] = [];
  /** A sum over every change to the gas, for the checksum; 0 while there has never been any. */
  private gasSum = 0;
  /** 1 for living units on the map, not inside a building. Worked out anew each update. */
  private readonly onMap: Uint8Array;
  /** 1 with fog of war. */
  readonly fogOn: number = 0;
  /** Tiles each side sees now, and has ever seen: one bit a side. Empty without fog. */
  readonly fogNow: Uint8Array;
  readonly fogEver: Uint8Array;
  /** A sum over the fog maps, for the checksum. */
  private fogSum = 0;

  // Player orders (play mode, team 0). See commands.ts.
  readonly order: Uint8Array;
  private readonly destX: Int32Array;
  private readonly destY: Int32Array;
  /** Flow-field goal tile for the current trip, or -1 to drive straight. */
  private readonly goal: Int32Array;
  private readonly anchorX: Int32Array;
  private readonly anchorY: Int32Array;
  /** Unit being escorted while guarding, or -1. */
  private readonly anchorUnit: Int32Array;
  readonly orderTarget: Int32Array;
  private readonly fireX: Int32Array;
  private readonly fireY: Int32Array;
  private readonly thenGuard: Uint8Array;
  private readonly stuck: Int32Array;
  private readonly lastDist: Int32Array;
  /** Within this distance of its spot, a unit that stops getting closer counts as arrived. */
  private readonly slack: Int32Array;
  /** Where the unit was at its last steering update, to notice when it is blocked. */
  private readonly seenX: Int32Array;
  private readonly seenY: Int32Array;
  /** Updates in a row with hardly any movement while trying to drive. */
  private readonly blocked: Int32Array;
  /** Updates left of sidestepping to the right after being blocked. */
  private readonly dodge: Int32Array;
  /** How often in a row a unit has had to sidestep: at 2 or more it routes round units standing in its way. */
  private readonly jam: Uint8Array;
  /** 1 for units that stood still at their last update (parked, or in a firing line). */
  readonly standing: Uint8Array;
  /** Which way round a firing line a unit is going to reach its target: 1 right, 2 left, 0 straight. */
  private readonly flank: Uint8Array;
  /** Updates left in which a unit in range steps closer, because friends behind it want to fire too. */
  private readonly press: Uint8Array;
  // Worked out anew at the start of every update's combat, so neither saved nor in the checksum:
  // how many units are after each target, the targets under fire, and the group of who fires.
  private after = new Int32Array(0);
  /** The enemies friendsTarget() has looked at in its present search carry that search's number. */
  private looked = new Int32Array(0);
  private looks = 0;
  private underFire = new Uint8Array(0);
  private calls: number[] = [];
  private readonly need = new Map<number, number>();
  /** Tiles where units stand still, refreshed every parkedTicks, and the same as a map. */
  private readonly parked: (readonly number[])[];
  private readonly parkedMap: readonly Uint8Array[];
  /** The moving group each unit belongs to (index into moveGroups), or -1. */
  private readonly groupOf: Int32Array;
  /** Each unit's place in its group's formation, relative to the group's leader point. */
  private readonly offX: Int32Array;
  private readonly offY: Int32Array;
  /** Groups moving together; null entries are free and reused. */
  private readonly moveGroups: (MoveGroup | null)[] = [];
  /** How much of its route each group has left, worked out again every update. */
  private readonly leadLeft: number[] = [];
  private buildBudget = 0;
  /** Every command applied, with the update it applied at, for replays. */
  readonly commandLog: LoggedCommand[] = [];

  // Shells in flight.
  private shellCount = 0;
  private shellImpact: Int32Array;
  private shellX: Int32Array;
  private shellY: Int32Array;
  private shellTarget: Int32Array;
  /** Match mode: each shell's weapon, side, 1 for force fire, and who fired it (a unit, or -1 - building). */
  private shellWeapon: Int32Array;
  private shellTeam: Uint8Array;
  private shellForce: Uint8Array;
  private shellSource: Int32Array;
  /** Percent of its weapon's damage each shell does (the rank of who fired it). */
  private shellBoost: Int32Array;
  /** Where each shot was fired from. */
  private shellFromX: Int32Array;
  private shellFromY: Int32Array;

  readonly squads: Squad[] = [];
  /**
   * The map as each side knows it: the rock, and only the buildings it has seen.
   * Routes, group places and straight-line checks use these; only running into
   * things uses the real map. Without fog both sides share the real map.
   */
  private readonly views: readonly TileMap[];
  /** Each side's routes, planned on its own map. */
  private readonly routes: readonly FlowFieldCache[];
  private readonly grid: BucketGrid;

  /** The side of each player, and how many sides there are. `team` in the rules is a player; allies are on one side. */
  readonly sideOf: readonly number[];
  readonly sides: number;

  /** Events from the last step(), EVENT_STRIDE values each. */
  events: Int32Array = new Int32Array(64 * EVENT_STRIDE);
  eventCount = 0;

  /**
   * `factions` (player first) is for match mode, which also needs `matchConfig()`
   * as `config`; `unitCount` is then the most units the match can hold.
   */
  constructor(
    seed: number,
    unitCount: number,
    mode: WorldMode = 'stress',
    config: StressConfig = CONFIG,
    factions: readonly number[] = [0, 1],
    setup: MatchSetup = defaultSetup(),
  ) {
    this.config = config;
    this.mode = mode;
    this.setup = { ...setup, armies: [[...setup.armies[0]], [...setup.armies[1]]] };
    this.sideOf = mode === 'match' && setup.sides ? [...setup.sides] : [0, 1];
    this.sides = Math.max(...this.sideOf) + 1;
    this.seed = seed;
    this.factions = [...factions];
    this.rng = new Rng(seed);
    this.count = unitCount;
    let ground = config.map.ground ?? flatGround(config.map.tiles, config.map.rocks);
    // Bridges that may fall change the ground, so this match gets its own.
    if (mode === 'match' && setup.bridges) ground = { ...ground, kind: ground.kind.slice(), rock: ground.rock.slice() };
    const cells = ground.width * ground.height;
    this.cells = cells;
    const start = config.map.spawns[0][1] * ground.width + config.map.spawns[0][0];
    this.map = new TileMap(ground, start);
    this.grid = new BucketGrid(config.map.tiles, BUCKET_TILES_LOG2);

    const n = unitCount;
    this.places = { from: new Int32Array(n * PLACE_FROM), spot: new Int32Array(n * 3) };
    this.x = new Int32Array(n);
    this.y = new Int32Array(n);
    this.hull = new Int32Array(n);
    this.turret = new Int32Array(n);
    this.hp = new Int32Array(n);
    this.alive = new Uint8Array(n);
    this.team = new Uint8Array(n);
    this.squadOf = new Int32Array(n);
    this.target = new Int32Array(n);
    this.reload = new Int32Array(n);
    this.respawn = new Int32Array(n);
    this.utype = new Uint8Array(n);
    this.pushX = new Int32Array(n);
    this.pushY = new Int32Array(n);
    this.radius = new Int32Array(n).fill(config.tank.radius);
    this.hitBy = new Int32Array(n).fill(-1);
    this.worth = new Int32Array(n);
    this.rank = new Uint8Array(n);
    this.dug = new Uint8Array(n);
    this.drive = new Int32Array(n);
    this.cool = new Int32Array(n);
    this.fought = new Int32Array(n);
    this.inside = new Int32Array(n).fill(-1);
    this.corroded = new Int32Array(n);
    this.off = new Int32Array(n);
    this.slowed = new Int32Array(n);
    this.perk = new Uint8Array(n);
    this.pass = new Int16Array(n);
    this.landX = new Int32Array(n);
    this.landY = new Int32Array(n);
    this.target2 = new Int32Array(n).fill(-1);
    this.reload2 = new Int32Array(n);
    this.gas = new Int32Array(mode === 'match' ? this.sideOf.length * cells : 0);
    this.onMap = new Uint8Array(n);
    this.rolling = new Int32Array(n);
    if (mode === 'match') this.fogOn = (setup.fog ?? (setup.kind === 'base' ? 1 : 0)) ? 1 : 0;
    this.views = this.fogOn
      ? Array.from({ length: this.sides }, () => new TileMap(ground, start))
      : [this.map];
    this.routes = this.views.map((v) => new FlowFieldCache(v, config.pathfinding.cacheSize));
    this.parked = this.views.map(() => NONE_PARKED);
    this.parkedMap = this.views.map(() => new Uint8Array(cells));
    const fogTiles = this.fogOn ? cells : 0;
    this.fogNow = new Uint8Array(fogTiles);
    this.fogEver = new Uint8Array(fogTiles);
    // Defenses fire too in a match.
    const shellCap = n + 16 + (mode === 'match' ? 512 : 0);
    this.shellImpact = new Int32Array(shellCap);
    this.shellX = new Int32Array(shellCap);
    this.shellY = new Int32Array(shellCap);
    this.shellTarget = new Int32Array(shellCap);
    this.shellWeapon = new Int32Array(shellCap);
    this.shellTeam = new Uint8Array(shellCap);
    this.shellForce = new Uint8Array(shellCap);
    this.shellSource = new Int32Array(shellCap);
    this.shellBoost = new Int32Array(shellCap);
    this.shellFromX = new Int32Array(shellCap);
    this.shellFromY = new Int32Array(shellCap);
    this.order = new Uint8Array(n).fill(ORDER_AI);
    this.destX = new Int32Array(n);
    this.destY = new Int32Array(n);
    this.goal = new Int32Array(n).fill(-1);
    this.anchorX = new Int32Array(n);
    this.anchorY = new Int32Array(n);
    this.anchorUnit = new Int32Array(n).fill(-1);
    this.orderTarget = new Int32Array(n).fill(-1);
    this.fireX = new Int32Array(n);
    this.fireY = new Int32Array(n);
    this.thenGuard = new Uint8Array(n);
    this.stuck = new Int32Array(n);
    this.lastDist = new Int32Array(n);
    this.slack = new Int32Array(n).fill(config.orders.stuckRadius);
    this.seenX = new Int32Array(n);
    this.seenY = new Int32Array(n);
    this.blocked = new Int32Array(n);
    this.dodge = new Int32Array(n);
    this.jam = new Uint8Array(n);
    this.standing = new Uint8Array(n);
    this.flank = new Uint8Array(n);
    this.press = new Uint8Array(n);
    this.groupOf = new Int32Array(n).fill(-1);
    this.offX = new Int32Array(n);
    this.offY = new Int32Array(n);

    // Units alternate teams; each team's units are grouped into squads in ID order.
    const size = config.squad.size;
    const perTeam = [Math.ceil(n / 2), n >> 1];
    if (mode === 'match') {
      // Every slot starts empty; units arrive as the match makes them.
      for (let i = 0; i < n; i++) {
        this.squadOf[i] = -1;
        this.resetOrder(i);
      }
      this.base = new Base(this, MAPS[this.setup.map] ?? MAPS[0]!, factions, this.setup);
      this.updateFog();
      for (let side = 0; side < this.sides; side++) this.viewChanged(side);
      return;
    }
    if (mode === 'play') {
      // Team 0 obeys the player; only team 1 gets computer squads.
      const squads = Math.ceil(perTeam[1]! / size);
      for (let s = 0; s < squads; s++) {
        this.squads.push({ team: 1, goal: -1, field: null, pendingGoal: -1, retargetAt: 0 });
      }
      for (let i = 0; i < n; i++) {
        const t = i & 1;
        this.team[i] = t;
        this.squadOf[i] = t === PLAYER_TEAM ? -1 : Math.floor((i >> 1) / size);
        this.spawn(i);
      }
      for (let s = 0; s < this.squads.length; s++) this.chooseGoal(s);
      return;
    }
    for (let t = 0; t < 2; t++) {
      const squads = Math.ceil(perTeam[t]! / size);
      for (let s = 0; s < squads; s++) {
        this.squads.push({ team: t, goal: -1, field: null, pendingGoal: -1, retargetAt: 0 });
      }
    }
    const firstSquad = [0, Math.ceil(perTeam[0]! / size)];
    for (let i = 0; i < n; i++) {
      const t = i & 1;
      this.team[i] = t;
      this.squadOf[i] = firstSquad[t]! + Math.floor((i >> 1) / size);
      this.spawn(i);
    }
    for (let s = 0; s < this.squads.length; s++) this.chooseGoal(s);
  }

  get unitCount(): number {
    return this.count;
  }

  step(): void {
    this.eventCount = 0;
    // Events from commands applied just before this update (such as a refused placement).
    const kept = this.commandEvents;
    this.commandEvents = [];
    for (let k = 0; k + EVENT_STRIDE <= kept.length; k += EVENT_STRIDE) {
      this.emit(kept[k]!, kept[k + 1]!, kept[k + 2]!, kept[k + 3]!, kept[k + 4]!, kept[k + 5]!, kept[k + 6]!);
    }
    this.buildBudget = this.updateSquads();
    if (this.base) this.base.update();
    else this.updateRespawns();
    if (this.base) {
      if (this.tick % 15 === 3) this.mend();
      for (let i = 0; i < this.count; i++) {
        this.onMap[i] = this.alive[i] && this.inside[i]! < 0 ? 1 : 0;
        if (this.drive[i]! > 0) this.useUp(i);
        if (this.cool[i]! > 0 && this.cools(i)) this.cool[i]!--;
      }
      if (this.tick % COMBAT.fog.everyTicks === 0) this.updateFog();
    }
    this.grid.rebuild(this.x, this.y, this.base ? this.onMap : this.alive, this.count);
    this.grid.noteSides(this.team, this.sideOf);
    if (this.mode !== 'stress' && this.tick % this.config.orders.parkedTicks === 0) this.findParked();
    if (this.base) {
      this.updateCombatMatch();
      this.updateMovement();
      this.base.shockCrossers();
      this.crushUnderfoot();
      this.updateShellsMatch();
      if (this.tick % COMBAT.gas.everyTicks === 0) this.updateGas();
    } else {
      this.updateCombat();
      this.updateMovement();
      this.updateShells();
    }
    this.tick++;
  }

  // ---- squads and pathfinding -------------------------------------------

  /** Returns how many flow-field builds are left for this update. */
  private updateSquads(): number {
    const { retargetMinTicks, retargetMaxTicks } = this.config.squad;
    for (let s = 0; s < this.squads.length; s++) {
      const squad = this.squads[s]!;
      if (this.tick >= squad.retargetAt) {
        this.chooseGoal(s);
        squad.retargetAt = this.tick + retargetMinTicks + this.rng.nextInt(retargetMaxTicks - retargetMinTicks + 1);
      }
    }
    // Build at most a few new fields per update, in squad order; squads keep
    // following their old field until the new one is ready.
    let budget = this.config.pathfinding.buildsPerTick;
    for (let s = 0; s < this.squads.length; s++) {
      const squad = this.squads[s]!;
      if (squad.pendingGoal < 0) continue;
      let field = this.routes[0]!.get(squad.pendingGoal, this.tick);
      if (!field) {
        if (budget <= 0) continue;
        budget--;
        field = this.routes[0]!.build(squad.pendingGoal, this.tick);
      }
      squad.field = field;
      squad.goal = squad.pendingGoal;
      squad.pendingGoal = -1;
    }
    for (const squad of this.squads) if (squad.field) squad.field.lastUsed = this.tick;
    return budget;
  }

  private chooseGoal(s: number): void {
    this.squads[s]!.pendingGoal = this.randomOpenCell(this.config.map.goalArea);
  }

  private randomOpenCell(rect: Rect): number {
    const [rx, ry, rw, rh] = rect;
    const size = this.map.width;
    for (;;) {
      const tx = rx + this.rng.nextInt(rw);
      const ty = ry + this.rng.nextInt(rh);
      const c = ty * size + tx;
      if (this.map.reachable[c]) return c;
    }
  }

  // ---- spawning ---------------------------------------------------------

  private spawn(i: number): void {
    const cell = this.randomOpenCell(this.config.map.spawns[this.team[i]!]!);
    const size = this.map.width;
    const tx = cell % size;
    const ty = (cell - tx) / size;
    this.x[i] = F.fromInt(tx) + this.rng.nextInt(F.ONE);
    this.y[i] = F.fromInt(ty) + this.rng.nextInt(F.ONE);
    const midX = F.fromInt(size >> 1);
    const midY = F.fromInt(this.map.height >> 1);
    this.hull[i] = A.atan2(midY - this.y[i]!, midX - this.x[i]!);
    this.turret[i] = this.hull[i]!;
    this.hp[i] = this.config.tank.hp;
    this.alive[i] = 1;
    this.target[i] = -1;
    this.reload[i] = this.config.tank.reloadTicks;
    this.respawn[i] = 0;
    if (this.squadOf[i]! < 0) this.resetOrder(i);
  }

  private updateRespawns(): void {
    for (let i = 0; i < this.count; i++) {
      if (this.alive[i]) continue;
      if (--this.respawn[i]! <= 0) this.spawn(i);
    }
  }

  // ---- combat -----------------------------------------------------------

  private updateCombat(): void {
    const tank = this.config.tank;
    const range2 = tank.range * tank.range;
    const reach = Math.ceil(tank.range / (this.grid.bucketTiles * F.ONE));
    const { start, items, side } = this.grid;

    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) continue;
      if (this.squadOf[i]! < 0) {
        if (this.utype[i] !== 0) continue; // harvesters carry no gun
        this.combatPlayer(i);
        continue;
      }
      const xi = this.x[i]!;
      const yi = this.y[i]!;
      const ti = this.team[i]!;

      // Drop a target that died or left range.
      let tgt = this.target[i]!;
      if (tgt >= 0) {
        const dx = this.x[tgt]! - xi;
        const dy = this.y[tgt]! - yi;
        if (!this.alive[tgt] || dx * dx + dy * dy > range2) tgt = -1;
      }
      // Look for the nearest enemy every few updates, staggered by ID.
      if (tgt < 0 && (i + this.tick) % tank.targetScanTicks === 0) {
        let best = range2 + 1;
        const bx = this.grid.bucketCoord(xi);
        const by = this.grid.bucketCoord(yi);
        for (let gy = Math.max(0, by - reach); gy <= Math.min(side - 1, by + reach); gy++) {
          for (let gx = Math.max(0, bx - reach); gx <= Math.min(side - 1, bx + reach); gx++) {
            const b = gy * side + gx;
            for (let k = start[b]!; k < start[b + 1]!; k++) {
              const j = items[k]!;
              if (this.team[j] === ti) continue;
              const dx = this.x[j]! - xi;
              const dy = this.y[j]! - yi;
              const d2 = dx * dx + dy * dy;
              if (d2 < best || (d2 === best && j < tgt)) {
                best = d2;
                tgt = j;
              }
            }
          }
        }
      }
      this.target[i] = tgt;

      // Turn the turret toward the target, or back to the front.
      const aim = tgt >= 0 ? A.atan2(this.y[tgt]! - yi, this.x[tgt]! - xi) : this.hull[i]!;
      this.turret[i] = A.turnToward(this.turret[i]!, aim, tank.turretTurnRate);

      if (this.reload[i]! > 0) this.reload[i]!--;
      if (tgt >= 0 && this.reload[i] === 0) {
        const off = A.diff(this.turret[i]!, aim);
        if (off <= tank.aimTolerance && off >= -tank.aimTolerance) this.fire(i, tgt);
      }
    }
  }

  private fire(i: number, tgt: number): void {
    const tank = this.config.tank;
    if (this.shellCount >= this.shellImpact.length) return;
    const t = this.turret[i]!;
    const sx = this.x[i]! + ((A.cos(t) * tank.barrelLength) >> 10);
    const sy = this.y[i]! + ((A.sin(t) * tank.barrelLength) >> 10);
    const ex = this.x[tgt]!;
    const ey = this.y[tgt]!;
    const dist = F.distance(sx, sy, ex, ey);
    const flight = Math.max(1, Math.floor((dist + tank.shellSpeed - 1) / tank.shellSpeed));
    const s = this.shellCount++;
    this.shellImpact[s] = this.tick + flight;
    this.shellX[s] = ex;
    this.shellY[s] = ey;
    this.shellTarget[s] = tgt;
    this.reload[i] = tank.reloadTicks + this.rng.nextInt(tank.reloadJitterTicks + 1);
    this.emit(EV_FIRED, i, sx, sy, ex, ey, flight);
  }

  private updateShells(): void {
    const tank = this.config.tank;
    const hit2 = tank.hitRadius * tank.hitRadius;
    let s = 0;
    while (s < this.shellCount) {
      if (this.shellImpact[s]! > this.tick) {
        s++;
        continue;
      }
      const tgt = this.shellTarget[s]!;
      if (tgt < 0) {
        // Fired at the ground: hits everything close to the spot, in ID order.
        for (let j = 0; j < this.count; j++) {
          if (!this.alive[j]) continue;
          const dx = this.x[j]! - this.shellX[s]!;
          const dy = this.y[j]! - this.shellY[s]!;
          if (dx * dx + dy * dy <= hit2) this.damage(j);
        }
      } else if (this.alive[tgt]) {
        const dx = this.x[tgt]! - this.shellX[s]!;
        const dy = this.y[tgt]! - this.shellY[s]!;
        if (dx * dx + dy * dy <= hit2) this.damage(tgt);
      }
      // Remove by moving the last shell into this slot.
      const last = --this.shellCount;
      this.shellImpact[s] = this.shellImpact[last]!;
      this.shellX[s] = this.shellX[last]!;
      this.shellY[s] = this.shellY[last]!;
      this.shellTarget[s] = this.shellTarget[last]!;
    }
  }

  private damage(tgt: number): void {
    const tank = this.config.tank;
    this.hp[tgt]! -= tank.damage;
    if (this.hp[tgt]! <= 0) {
      this.alive[tgt] = 0;
      this.respawn[tgt] = tank.respawnTicks;
      this.target[tgt] = -1;
      this.emit(EV_DESTROYED, tgt, this.x[tgt]!, this.y[tgt]!, 0, 0, 0);
    } else if (this.mode !== 'stress' && this.team[tgt] === PLAYER_TEAM) {
      this.emit(EV_ATTACKED, tgt, this.x[tgt]!, this.y[tgt]!, 0, 0, 0);
    }
  }


  // ---- combat in a match (Phase 4) ------------------------------------------
  //
  // A target is a number: -1 for none, a unit number below `count`, or
  // `count + id` for building `id`. Weapons, armor and the damage table come
  // from data/ (see catalog.ts).

  /** Firing range of unit i: its weapon's in a match, the test tank's otherwise. */
  rangeOf(i: number): number {
    const w = this.base ? UNITS[this.utype[i]!]!.weapon : -1;
    return w >= 0 ? WEAPONS[w]!.range : this.config.tank.range;
  }

  /** Percent of weapon w's damage that lands on armor class `armor` (0 when it can't hit it at all). */
  static hitPercent(w: Weapon, armor: number): number {
    if (armor === ARMOR_AIR ? !w.air : !w.ground) return 0;
    const p = COMBAT.damagePercent[w.type]![armor]!;
    return armor === ARMOR_AIR ? Math.trunc((p * w.airPercent) / 100) : p;
  }

  /** Whether two players are enemies: on different sides. */
  foes(a: number, b: number): boolean {
    return a >= 0 && b >= 0 && this.sideOf[a] !== this.sideOf[b];
  }

  /** Whether unit j is a living enemy that `team` can see and weapon w can hurt. */
  private canHitUnit(j: number, team: number, w: Weapon): boolean {
    return !!this.alive[j] && this.foes(this.team[j]!, team) && this.inside[j]! < 0 && this.sees(team, this.x[j]!, this.y[j]!) && !w.buildingsOnly && World.hitPercent(w, UNITS[this.utype[j]!]!.armor) > 0;
  }

  private validTarget(i: number, t: number, w: Weapon): boolean {
    if (t < 0) return false;
    if (t < this.count) return this.canHitUnit(t, this.team[i]!, w);
    // Walls are obstacles, not targets: only Force fire hits them.
    return this.base!.targetable(t - this.count, this.team[i]!) && this.base!.known(t - this.count, this.team[i]!) && !this.base!.isWall(t - this.count) && World.hitPercent(w, ARMOR_STRUCTURE) > 0;
  }

  /** The spot unit i aims at for target t: a unit's centre, or the nearest point of a building. */
  private aimPoint(i: number, t: number): [Fixed, Fixed] {
    if (t < this.count) return [this.x[t]!, this.y[t]!];
    return this.base!.nearestPoint(t - this.count, this.x[i]!, this.y[i]!);
  }

  /** Distance from (x, y) to target t (to the nearest point of a building). */
  private targetDistance(x: Fixed, y: Fixed, t: number): number {
    if (t < this.count) return F.distance(x, y, this.x[t]!, this.y[t]!);
    const [px, py] = this.base!.nearestPoint(t - this.count, x, y);
    return F.distance(x, y, px, py);
  }

  /** Whether target t is at most `reach` from (x, y). The same as asking for the distance, without a square root. */
  private within(x: Fixed, y: Fixed, t: number, reach: number): boolean {
    if (t >= this.count) return this.targetDistance(x, y, t) <= reach;
    const dx = this.x[t]! - x;
    const dy = this.y[t]! - y;
    return reach >= 0 && dx * dx + dy * dy < (reach + 1) * (reach + 1);
  }

  /**
   * Nearest unit within `radius` of (x, y) that an enemy of `team` with weapon
   * w can hurt, or -1 (nearest first, lowest number on a tie).
   */
  nearestEnemyAt(team: number, x: Fixed, y: Fixed, radius: number, w: Weapon, fits?: (j: number) => boolean): number {
    const r2 = radius * radius;
    const reach = Math.ceil(radius / (this.grid.bucketTiles * F.ONE));
    const { start, items, side } = this.grid;
    const { x: xs, y: ys, team: teams, sideOf } = this;
    const own = sideOf[team];
    const holds = this.grid.holds;
    const foes = ~(1 << own!);
    const wide = this.grid.bucketTiles * F.ONE;
    const bx = this.grid.bucketCoord(x);
    const by = this.grid.bucketCoord(y);
    let best = r2 + 1;
    let found = -1;
    // Ring after ring of buckets outward from the spot: once one is found, what lies farther off needn't be looked at.
    for (let ring = 0; ring <= reach; ring++) {
      const off = (ring - 1) * wide - DRIFT;
      if (off > 0 && off * off > best) break;
      const y0 = Math.max(0, by - ring);
      const y1 = Math.min(side - 1, by + ring);
      const x0 = Math.max(0, bx - ring);
      const x1 = Math.min(side - 1, bx + ring);
      for (let gy = y0; gy <= y1; gy++) {
        const whole = gy === by - ring || gy === by + ring;
        for (let gx = whole ? x0 : bx - ring; gx <= x1; gx += whole ? 1 : 2 * ring) {
          if (gx < 0) continue;
          const b = gy * side + gx;
          if (!(holds[b]! & foes)) continue;
          for (let k = start[b]!, end = start[b + 1]!; k < end; k++) {
            const j = items[k]!;
            if (sideOf[teams[j]!] === own) continue;
            const dx = xs[j]! - x;
            const dy = ys[j]! - y;
            const d2 = dx * dx + dy * dy;
            if ((d2 < best || (d2 === best && j < found)) && this.canHitUnit(j, team, w) && (!fits || fits(j))) {
              best = d2;
              found = j;
            }
          }
        }
      }
    }
    return found;
  }

  /** Whether a spot is on high ground. */
  highAt(x: Fixed, y: Fixed): boolean {
    return this.map.ground.level[this.map.cellAt(x, y)] === 1;
  }

  /**
   * Whether a shot from (x0, y0) reaches (x1, y1) without a mountain or city
   * block in between: looks at every tile the straight line crosses.
   */
  clearShot(x0: Fixed, y0: Fixed, x1: Fixed, y1: Fixed): boolean {
    const { cover, stops, width } = this.map.ground;
    if (!cover[this.map.cellAt(x0, y0)]) return true;
    let cx = x0 >> F.FRACTION_BITS;
    let cy = y0 >> F.FRACTION_BITS;
    const ex = x1 >> F.FRACTION_BITS;
    const ey = y1 >> F.FRACTION_BITS;
    const sx = x1 > x0 ? 1 : -1;
    const sy = y1 > y0 ? 1 : -1;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    // How far it is to the next tile edge each way.
    let nx = sx > 0 ? F.ONE - (x0 & (F.ONE - 1)) : x0 & (F.ONE - 1);
    let ny = sy > 0 ? F.ONE - (y0 & (F.ONE - 1)) : y0 & (F.ONE - 1);
    while (cx !== ex || cy !== ey) {
      if (cy === ey || (cx !== ex && nx * dy <= ny * dx)) {
        cx += sx;
        nx += F.ONE;
      } else {
        cy += sy;
        ny += F.ONE;
      }
      // The last tile is the target's own.
      if (stops[cy * width + cx] && (cx !== ex || cy !== ey)) return false;
    }
    return true;
  }

  /** How far a weapon with range `range` reaches at (x, y) from high or low ground. */
  private reachAt(range: Fixed, high: boolean, x: Fixed, y: Fixed): Fixed {
    return high && !this.highAt(x, y) ? range + COMBAT.highGroundRange : range;
  }

  /** Whether unit i is an aircraft. */
  flies(i: number): boolean {
    return UNITS[this.utype[i]!]!.armor === ARMOR_AIR;
  }

  /** Whether a shot of weapon w from (x0, y0) gets to unit t: rock is no cover for an aircraft, nor from one. */
  private clearTo(w: Weapon, x0: Fixed, y0: Fixed, t: number): boolean {
    return w.over === 1 || this.flies(t) || this.clearShot(x0, y0, this.x[t]!, this.y[t]!);
  }

  /** Whether unit i could hit the spot (x, y) from where it stands, as far as range and rock go; `up` for an aircraft there. */
  private canReach(i: number, x: Fixed, y: Fixed, up = false): boolean {
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const d = F.distance(xi, yi, x, y);
    const range = this.rangeOf(i);
    if (d > range && (d > range + COMBAT.highGroundRange || d > this.reachAt(range, this.highAt(xi, yi), x, y))) return false;
    return up || WEAPONS[UNITS[this.utype[i]!]!.weapon]!.over === 1 || this.clearShot(xi, yi, x, y);
  }

  /** The same for target t. */
  private canShoot(i: number, t: number): boolean {
    const [x, y] = this.aimPoint(i, t);
    return this.canReach(i, x, y, t < this.count && this.flies(t));
  }

  /** Nearest enemy unit of `team` that weapon w could hit from (x, y): in range (`extra` more for a building's size) and with no rock in the way. */
  nearestInSights(team: number, x: Fixed, y: Fixed, w: Weapon, extra = 0): number {
    const high = this.highAt(x, y);
    const range = w.range + extra;
    const j = this.nearestEnemyAt(team, x, y, high ? range + COMBAT.highGroundRange : range, w);
    if (j < 0) return -1;
    const fits = (t: number): boolean =>
      F.distance(x, y, this.x[t]!, this.y[t]!) <= this.reachAt(range, high, this.x[t]!, this.y[t]!) && this.clearTo(w, x, y, t);
    if (fits(j)) return j;
    // The nearest one is behind rock or out of reach: the nearest of the others that isn't.
    return this.nearestEnemyAt(team, x, y, high ? range + COMBAT.highGroundRange : range, w, fits);
  }

  private updateCombatMatch(): void {
    this.findFights();
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) continue;
      const w = UNITS[this.utype[i]!]!.weapon;
      if (w < 0 || this.inside[i]! >= ABOARD || this.off[i]! > this.tick || this.leaping(i)) continue;
      if (this.inside[i]! >= 0) this.combatInside(i, WEAPONS[w]!);
      else this.combatUnit(i, WEAPONS[w]!);
      const second = UNITS[this.utype[i]!]!.second;
      if (second >= 0) this.combatSecond(i, WEAPONS[second]!);
    }
    this.base!.updateDefenses();
  }

  /** The pairs in `calls`, as one number each. */
  private readonly called = new Set<number>();

  /** Notes which targets units are after and which are under fire, for units that could join in. */
  private findFights(): void {
    const n = this.count + this.base!.buildings.length;
    if (this.after.length < n) {
      this.after = new Int32Array(n + 64);
      this.looked = new Int32Array(n + 64);
      this.underFire = new Uint8Array(n + 64);
    }
    this.after.fill(0);
    this.looked.fill(0);
    this.looks = 0;
    this.underFire.fill(0);
    this.calls.length = 0;
    this.called.clear();
    this.need.clear();
    for (let i = 0; i < this.count; i++) {
      const t = this.target[i]!;
      if (!this.alive[i] || t < 0) continue;
      this.after[t]!++;
      if (this.inside[i]! < 0 ? !this.canShoot(i, t) : this.targetDistance(this.x[i]!, this.y[i]!, t) > this.rangeOf(i)) continue;
      this.underFire[t] = 1;
      const g = this.groupOf[i]!;
      if (g < 0) continue;
      // Once for each target and group, however many of the group fire at it.
      const call = t * CALL_GROUPS + g;
      if (this.called.has(call)) continue;
      this.called.add(call);
      this.calls.push(t, g);
    }
  }

  /**
   * Whether the fight around target t needs more of `team`: a few units for each
   * enemy there, so a whole army comes for an army, but not for one scout.
   * Worked out once an update for each part of the map, and counted down by joinIn.
   */
  private needsMore(team: number, t: number): boolean {
    return this.need.get(this.needKey(team, t))! > 0;
  }

  /** The key in `need` for the fight around t, filled in when first asked for. */
  private needKey(team: number, t: number): number {
    const [x, y] = this.targetSpot(t);
    const key = ((x >> NEED_SHIFT) * 1024 + (y >> NEED_SHIFT)) * MAX_PLAYERS + this.sideOf[team]!;
    if (!this.need.has(key)) {
      let n = t < this.count ? 0 : COMBAT.callCrowdBuilding;
      for (let j = 0; j < this.count; j++) {
        if (!this.alive[j]) continue;
        if (this.foes(this.team[j]!, team)) {
          if (!this.sees(team, this.x[j]!, this.y[j]!)) continue;
          if (F.distance(x, y, this.x[j]!, this.y[j]!) <= COMBAT.callRadius) n += COMBAT.callCrowd;
        } else if (this.target[j]! >= 0) {
          const [tx, ty] = this.targetSpot(this.target[j]!);
          if (F.distance(x, y, tx, ty) <= COMBAT.callRadius) n--;
        }
      }
      this.need.set(key, n);
    }
    return key;
  }

  private targetSpot(t: number): [Fixed, Fixed] {
    return t < this.count ? [this.x[t]!, this.y[t]!] : this.base!.nearestPoint(t - this.count, 0, 0);
  }

  /** Counts a unit of `team` that was called to target t. */
  private joinIn(team: number, t: number): void {
    const key = this.needKey(team, t);
    this.need.set(key, this.need.get(key)! - 1);
    this.after[t]!++;
  }

  /** The nearest target unit i's group is firing at, sooner one with few friends after it; or -1. */
  private groupsTarget(i: number, w: Weapon): number {
    const g = this.groupOf[i]!;
    if (g < 0) return -1;
    let best = -1;
    let bestD = 0;
    for (let k = 0; k < this.calls.length; k += 2) {
      const t = this.calls[k]!;
      if (this.calls[k + 1] !== g || t === best || !this.validTarget(i, t, w)) continue;
      if (!this.needsMore(this.team[i]!, t)) continue;
      const away = this.targetDistance(this.x[i]!, this.y[i]!, t);
      if (away > COMBAT.groupCallRadius) continue;
      const d = away + this.after[t]! * CROWD_DETOUR;
      if (best < 0 || d < bestD || (d === bestD && t < best)) {
        best = t;
        bestD = d;
      }
    }
    return best;
  }

  private combatUnit(i: number, w: Weapon): void {
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const o = this.order[i]!;
    let tgt = this.target[i]!;
    let ground = false;
    if (o === ORDER_FORCE_MOVE || o === ORDER_HARVEST) {
      tgt = -1;
    } else if (o === ORDER_ATTACK) {
      const t = this.orderTarget[i]!;
      tgt = -1;
      if (this.validTarget(i, t, w)) {
        tgt = t;
      } else if (t >= 0 && t < this.count && this.alive[t] && this.foes(this.team[t]!, this.team[i]!) && !this.sees(this.team[i]!, this.x[t]!, this.y[t]!)) {
        // It slipped into the fog: look for it where it was last seen.
        this.attackMove([i], this.x[t]!, this.y[t]!);
      } else {
        this.resetOrder(i);
      }
    } else if (o === ORDER_FORCE_FIRE) {
      tgt = -1;
      // Told to fire at a unit or a building: stop once it is gone.
      const t = this.orderTarget[i]!;
      if (t >= 0 && !(t < this.count ? this.alive[t] : this.base!.standing(t - this.count))) this.resetOrder(i);
      else ground = true;
    } else {
      // Fire back: an idle unit hit by an enemy it can't reach guards its spot, which lets it chase.
      const by = this.hitBy[i]!;
      const dug = this.dug[i] === 1;
      if (o === ORDER_IDLE && !dug && tgt < 0 && by >= 0 && this.canHitUnit(by, this.team[i]!, w)) {
        this.guardSpot(i, xi, yi);
        tgt = by;
      }
      this.hitBy[i] = -1;
      // Fire at what comes near. Guards chase enemy units further, but only around the spot they guard.
      const guard = this.order[i] === ORDER_GUARD && !dug;
      // On an attack move, units look further than they can fire and close in, so the rows behind join the fight.
      const hunting = o === ORDER_ATTACK_MOVE;
      const radius = guard
        ? Math.max(this.config.orders.guardRadius, w.range)
        : hunting
          ? Math.max(COMBAT.engageRadius, w.range)
          : w.range;
      if (guard && this.anchorUnit[i]! >= 0 && this.alive[this.anchorUnit[i]!]) {
        this.anchorX[i] = this.x[this.anchorUnit[i]!]!;
        this.anchorY[i] = this.y[this.anchorUnit[i]!]!;
      }
      const cx = guard ? this.anchorX[i]! : xi;
      const cy = guard ? this.anchorY[i]! : yi;
      if (tgt >= 0) {
        // Called to a friend's fight further off: stay on it while it is under fire.
        const reach = hunting ? COMBAT.groupCallRadius : this.thenGuard[i] === GUARD_AUTO ? COMBAT.callRadius : 0;
        const keep =
          this.validTarget(i, tgt, w) &&
          (!hunting && !guard
            ? this.canShoot(i, tgt)
            : (this.underFire[tgt] && this.within(cx, cy, tgt, reach)) || tgt < this.count || hunting
              ? this.within(cx, cy, tgt, radius)
              : this.canShoot(i, tgt));
        if (!keep) tgt = -1;
      }
      const lost = this.target[i]! >= 0 && tgt < 0;
      if (lost || (i + this.tick) % COMBAT.targetScanTicks === 0) {
        // Still closing in: something nearer may have come into range.
        const closing = tgt >= 0 && (hunting || guard) && !this.canShoot(i, tgt);
        if (tgt < 0 || closing) {
          const found = this.findTarget(i, w, cx, cy, radius, hunting);
          if (found >= 0) tgt = found;
        }
        if (tgt < 0 && hunting) {
          // Part of the group is fighting: the rest comes too.
          tgt = this.groupsTarget(i, w);
          if (tgt >= 0) this.joinIn(this.team[i]!, tgt);
        } else if (tgt < 0 && !dug && (this.order[i] === ORDER_IDLE || this.thenGuard[i] === GUARD_AUTO)) {
          // A unit with nothing to do joins in when a friend close by is fighting.
          const t = this.friendsTarget(i, w, cx, cy);
          if (t >= 0) {
            if (this.order[i] === ORDER_IDLE) this.guardSpot(i, xi, yi);
            tgt = t;
            this.joinIn(this.team[i]!, t);
          }
        }
      }
    }
    // On patrol: don't be drawn far away from it.
    if (tgt >= 0 && this.order[i] === ORDER_ATTACK_MOVE && this.groupOf[i]! >= 0) {
      const grp = this.moveGroups[this.groupOf[i]!];
      if (grp?.loop && this.targetDistance(grp.ax, grp.ay, tgt) > COMBAT.patrol.leash) tgt = -1;
    }
    this.target[i] = tgt;

    let ax = this.hull[i]!;
    let inRange = false;
    let ex = 0;
    let ey = 0;
    if (ground) {
      [ex, ey] = this.fireSpot(i);
      inRange = this.canReach(i, ex, ey);
      ax = A.atan2(ey - yi, ex - xi);
    } else if (tgt >= 0) {
      [ex, ey] = this.aimPoint(i, tgt);
      inRange = this.canReach(i, ex, ey, tgt < this.count && this.flies(tgt));
      ax = A.atan2(ey - yi, ex - xi);
    }
    const type = UNITS[this.utype[i]!]!;
    this.turret[i] = A.turnToward(this.turret[i]!, ax, type.turn);
    if (this.reload[i]! > 0) this.reload[i]!--;
    // On the move its legs are up; it braces again once it stands.
    if (type.brace > 0 && this.rolling[i]! >= COMBAT.crush.minSpeed) this.reload[i] = Math.max(this.reload[i]!, type.brace);
    if (inRange && this.reload[i] === 0) {
      const off = A.diff(this.turret[i]!, ax);
      if (off <= COMBAT.aimTolerance && off >= -COMBAT.aimTolerance) {
        const t = this.turret[i]!;
        const barrel = type.look === 'infantry' ? this.radius[i]! : this.config.tank.barrelLength;
        const sx = xi + ((A.cos(t) * barrel) >> 10);
        const sy = yi + ((A.sin(t) * barrel) >> 10);
        this.launch(sx, sy, ex, ey, ground ? -1 : tgt, w, this.team[i]!, ground ? 1 : 0, i);
        this.reloadAfterShot(i, w);
      }
    }
  }

  /** Unit i's second weapon, on a mount of its own, fires at the nearest thing it can hit, whatever the first one does. */
  private combatSecond(i: number, w: Weapon): void {
    if (this.reload2[i]! > 0) this.reload2[i]!--;
    const [x, y] = [this.x[i]!, this.y[i]!];
    let t = this.target2[i]!;
    if (t >= 0 && !(this.canHitUnit(t, this.team[i]!, w) && F.distance(x, y, this.x[t]!, this.y[t]!) <= w.range)) t = -1;
    if (t < 0 && (i + this.tick) % COMBAT.targetScanTicks === 0) t = this.nearestInSights(this.team[i]!, x, y, w);
    this.target2[i] = t;
    if (t < 0 || this.reload2[i]! > 0) return;
    this.launch(x, y, this.x[t]!, this.y[t]!, t, w, this.team[i]!, 0, i);
    this.reload2[i] = this.shotTicks(i, w);
    this.fought[i] = this.tick;
  }

  /** Updates between two shots of unit i's weapon w. */
  private shotTicks(i: number, w: Weapon): number {
    let ticks = w.reload + this.rng.nextInt((w.reload >> 3) + 1);
    if (this.drive[i]! > 0 && UNITS[this.utype[i]!]!.ability === 'overdrive') ticks = Math.trunc((ticks * 100) / COMBAT.overdrive.ratePercent);
    if (this.upgraded(i, UPGRADE_FIRE)) ticks = Math.trunc((ticks * 100) / (100 + COMBAT.upgrades[UPGRADE_FIRE]!.percent));
    return ticks;
  }

  /** Unit i has fired weapon w: the time until its next shot. */
  private reloadAfterShot(i: number, w: Weapon): void {
    const ticks = this.shotTicks(i, w);
    this.reload[i] = ticks;
    this.fought[i] = this.tick;
    // A Demolition Crew's ability is its charge, so both are ready together.
    if (w.fuse > 0) this.cool[i] = ticks;
  }

  /** A soldier inside a building fires from it at enemy units, with the range counted from its walls. */
  private combatInside(i: number, w: Weapon): void {
    const id = this.inside[i]!;
    const [cx, cy, half] = this.base!.middle(id);
    if (this.reload[i]! > 0) this.reload[i]!--;
    let tgt = this.target[i]!;
    if (tgt >= this.count || !this.reachesFrom(id, tgt, w, this.team[i]!)) tgt = -1;
    if (tgt < 0 && (i + this.tick) % COMBAT.targetScanTicks === 0) {
      tgt = this.nearestInSights(this.team[i]!, cx, cy, w, half);
      if (!this.reachesFrom(id, tgt, w, this.team[i]!)) tgt = -1;
    }
    this.target[i] = tgt;
    if (tgt < 0) return;
    const a = A.atan2(this.y[tgt]! - cy, this.x[tgt]! - cx);
    this.turret[i] = a;
    if (this.reload[i]! > 0) return;
    this.launch(cx + ((A.cos(a) * half) >> 10), cy + ((A.sin(a) * half) >> 10), this.x[tgt]!, this.y[tgt]!, tgt, w, this.team[i]!, 0, i);
    this.reloadAfterShot(i, w);
  }

  private reachesFrom(id: number, t: number, w: Weapon, team: number): boolean {
    if (t < 0 || !this.canHitUnit(t, team, w)) return false;
    return this.buildingReaches(id, w, t);
  }

  /** Nearest enemy unit that weapon w on building `id` reaches, passing over those too near for it, or -1. */
  nearestFor(id: number, w: Weapon, extra: number): number {
    const [cx, cy] = this.base!.middle(id);
    const range = w.range + extra + (this.highAt(cx, cy) ? COMBAT.highGroundRange : 0);
    return this.nearestEnemyAt(this.base!.buildings[id]!.owner, cx, cy, range, w, (t) => this.buildingReaches(id, w, t));
  }

  /** Whether weapon w in or on building `id` reaches unit t: range counts from its walls, and rock stops the shot. */
  buildingReaches(id: number, w: Weapon, t: number): boolean {
    const [x, y] = [this.x[t]!, this.y[t]!];
    const [px, py] = this.base!.nearestPoint(id, x, y);
    const [cx, cy] = this.base!.middle(id);
    const d = F.distance(px, py, x, y);
    return d >= w.minRange && d <= this.reachAt(w.range, this.highAt(cx, cy), x, y) && this.clearTo(w, cx, cy, t);
  }

  // ---- battle systems: fog, ranks, mending, crushing, abilities ----------------

  /** Whether `team` sees the spot (x, y) now. Always, without fog. */
  sees(team: number, x: Fixed, y: Fixed): boolean {
    return this.sideSees(this.sideOf[team]!, x, y);
  }

  /** Whether anyone on `side` sees the spot (x, y) now. */
  private sideSees(side: number, x: Fixed, y: Fixed): boolean {
    return !this.fogOn || ((this.fogNow[this.map.cellAt(x, y)]! >> side) & 1) === 1;
  }

  /** Works out what each side sees: a circle round each of its units and buildings. */
  private updateFog(): void {
    if (!this.fogOn) return;
    const size = this.map.width;
    this.fogNow.fill(0);
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i] || this.inside[i]! >= 0) continue;
      reveal(this.fogNow, size, this.map.height, this.x[i]! >> F.FRACTION_BITS, this.y[i]! >> F.FRACTION_BITS, UNITS[this.utype[i]!]!.sight, 1 << this.sideOf[this.team[i]!]!);
    }
    this.base!.revealFog(this.fogNow);
    let sum = 0;
    const shift = 1 << this.sides;
    for (let c = 0; c < this.fogNow.length; c++) {
      this.fogEver[c]! |= this.fogNow[c]!;
      sum = (Math.imul(sum, 31) + this.fogNow[c]! + shift * this.fogEver[c]!) | 0;
    }
    this.fogSum = sum;
    this.base!.remember();
  }

  /** What `team` knows of each tile, as FOG_ values for the screen. */
  writeFog(team: number): Uint8Array {
    const out = new Uint8Array(this.fogNow.length);
    const side = this.sideOf[team]!;
    for (let c = 0; c < out.length; c++) {
      out[c] = (this.fogNow[c]! >> side) & 1 ? FOG_CLEAR : (this.fogEver[c]! >> side) & 1 ? FOG_SEEN : FOG_UNSEEN;
    }
    return out;
  }

  /** Whether unit i is a vehicle or mech whose player has researched upgrade `k`. */
  private upgraded(i: number, k: number): boolean {
    const have = this.base ? this.base.players[this.team[i]!]!.upgrades : 0;
    return ((have >> k) & 1) === 1 && isVehicle(this.utype[i]!);
  }

  /** Full hit points of unit i at its rank. */
  maxHp(i: number): number {
    return fullHp(this.utype[i]!, this.rank[i]!, this.upgraded(i, UPGRADE_ARMOR));
  }

  /** One update of the ability unit i is using. */
  private useUp(i: number): void {
    const ability = UNITS[this.utype[i]!]!.ability;
    if (ability === 'overdrive') {
      this.strain(i);
      return;
    }
    if (!this.alive[i]) {
      this.drive[i]!--;
      return;
    }
    if (ability === 'leap') {
      this.x[i]! += Math.trunc((this.landX[i]! - this.x[i]!) / this.drive[i]!);
      this.y[i]! += Math.trunc((this.landY[i]! - this.y[i]!) / this.drive[i]!);
    }
    this.drive[i]!--;
    if (ability === 'leap' && this.drive[i] === 0) this.land(i);
    if (ability === 'burrow' && this.drive[i] === COMBAT.burrow.shakeTicks) this.emit(EV_BURROW, i, this.x[i]!, this.y[i]!, 1, this.team[i]!, 0);
    if (ability === 'burrow' && this.drive[i] === 0) this.surface(i);
    if (ability === 'gasTrail' && this.onMap[i] && this.drive[i]! % COMBAT.gasTrail.everyTicks === 0) this.layGas(this.team[i]!, this.x[i]!, this.y[i]!, COMBAT.gasTrail.radius);
  }

  /** How fast unit i drives, in percent of its usual speed. */
  private paceOf(i: number): number {
    let pace = 100;
    if (this.drive[i]! > 0) {
      const ability = UNITS[this.utype[i]!]!.ability;
      if (ability === 'overdrive') pace = COMBAT.overdrive.ratePercent;
      else if (ability === 'stim') pace = COMBAT.stim.speedPercent;
    }
    if (this.upgraded(i, UPGRADE_SPEED)) pace = Math.trunc((pace * (100 + COMBAT.upgrades[UPGRADE_SPEED]!.percent)) / 100);
    if (this.perk[i]! & PERK_SPEED) pace = Math.trunc((pace * CRATES.speedPercent) / 100);
    if (this.slowed[i]! > this.tick) pace = Math.trunc((pace * COMBAT.slowPercent) / 100);
    return pace;
  }

  // ---- gas and Corrode ----------------------------------------------------------

  /** A cloud of player `team`'s gas round (x, y). Gas already there stays as long as the new. */
  layGas(team: number, x: Fixed, y: Fixed, radius: number, ticks = COMBAT.gas.ticks): void {
    const until = this.tick + ticks;
    const { stops } = this.map.ground;
    this.eachTileNear(x, y, radius, (c) => {
      if (!stops[c]) this.setGas(team * this.cells + c, until);
    });
  }

  /** Takes the gas of player `team`'s enemies away round (x, y). */
  clearEnemyGas(team: number, x: Fixed, y: Fixed, radius: number): void {
    if (this.gasTiles.length === 0) return;
    for (let p = 0; p < this.sideOf.length; p++) {
      if (!this.foes(p, team)) continue;
      this.eachTileNear(x, y, radius, (c) => {
        if (this.gas[p * this.cells + c]) this.setGas(p * this.cells + c, 0);
      });
    }
    this.gasTiles = this.gasTiles.filter((k) => this.gas[k]! > 0);
  }

  private setGas(k: number, until: number): void {
    if (this.gas[k] === until) return;
    if (this.gas[k] === 0) this.gasTiles.push(k);
    this.gas[k] = until;
    this.gasSum = (Math.imul(this.gasSum, 31) + Math.imul(k, 7919) + until + 1) | 0;
  }

  /** Calls `each` with every tile whose middle is within `radius` of (x, y), and always the tile (x, y) is on. */
  private eachTileNear(x: Fixed, y: Fixed, radius: number, each: (cell: number) => void): void {
    const { width, height } = this.map;
    const own = this.map.cellAt(x, y);
    const x0 = Math.max(0, (x - radius) >> F.FRACTION_BITS);
    const x1 = Math.min(width - 1, (x + radius) >> F.FRACTION_BITS);
    const y0 = Math.max(0, (y - radius) >> F.FRACTION_BITS);
    const y1 = Math.min(height - 1, (y + radius) >> F.FRACTION_BITS);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const dx = F.fromInt(tx) + F.HALF - x;
        const dy = F.fromInt(ty) + F.HALF - y;
        const c = ty * width + tx;
        if (c === own || dx * dx + dy * dy <= radius * radius) each(c);
      }
    }
  }

  /** Whether player `team`'s gas lies on the spot (x, y). */
  gasAt(team: number, x: Fixed, y: Fixed): boolean {
    return this.gas[team * this.cells + this.map.cellAt(x, y)]! > this.tick;
  }

  /** Every few updates: gas thins out, Scrubber Towers clear it, and enemy soldiers in it without a mask are hurt. */
  private updateGas(): void {
    if (this.gasTiles.length === 0) return;
    this.base!.scrubGas();
    this.gasTiles = this.gasTiles.filter((k) => {
      if (this.gas[k]! > this.tick) return true;
      this.gas[k] = 0;
      return false;
    });
    if (this.gasTiles.length === 0) return;
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i] || this.inside[i]! >= 0) continue;
      const type = UNITS[this.utype[i]!]!;
      if (type.look !== 'infantry' || type.faction < 0 || FACTIONS[type.faction]!.masked) continue;
      for (let p = 0; p < this.sideOf.length; p++) {
        if (!this.foes(p, this.team[i]!) || !this.gasAt(p, this.x[i]!, this.y[i]!)) continue;
        this.wound(i, COMBAT.gas.damage, p, -1);
        break; // clouds of two enemies hurt no more than one
      }
    }
  }

  /** The gas player `viewer` sees (-1 for all of it), GAS_STRIDE values a tile. */
  writeGas(viewer = -1): Int32Array {
    const left = new Map<number, number>();
    for (const k of this.gasTiles) {
      const c = k % this.cells;
      if (viewer >= 0 && this.fogOn && !((this.fogNow[c]! >> this.sideOf[viewer]!) & 1)) continue;
      const n = this.gas[k]! - this.tick;
      if (n > (left.get(c) ?? 0)) left.set(c, n);
    }
    const out = new Int32Array(left.size * GAS_STRIDE);
    let o = 0;
    for (const [c, n] of left) {
      out[o++] = c;
      out[o++] = n;
    }
    return out;
  }

  /** One update of Overdrive: it wears the unit down bit by bit, never to nothing. */
  private strain(i: number): void {
    const ticks = COMBAT.overdrive.ticks;
    const cost = Math.trunc((this.maxHp(i) * COMBAT.overdrive.hpCostPercent) / 100);
    const spent = (t: number): number => Math.trunc((cost * t) / ticks);
    const t = ticks - this.drive[i]!;
    this.drive[i]!--;
    if (!this.alive[i]) return;
    this.hp[i] = Math.max(1, this.hp[i]! - (spent(t + 1) - spent(t)));
    this.fought[i] = this.tick;
  }

  /** Whether Field Maintenance is mending unit i: a vehicle or mech of such a faction that has neither fired nor taken damage for long enough. */
  private maintained(i: number): boolean {
    const t = UNITS[this.utype[i]!]!;
    return (
      t.faction >= 0 &&
      FACTIONS[t.faction]!.fieldMaintenance === 1 &&
      isVehicle(t.index) &&
      this.tick - this.fought[i]! >= COMBAT.maintenance.delayTicks
    );
  }

  /** Once a second: Elite units heal slowly, and Field Maintenance mends vehicles left alone. */
  private mend(): void {
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) continue;
      const full = this.maxHp(i);
      if (this.hp[i]! >= full) continue;
      let tenths = COMBAT.veterancy.healPercentPerSecond[this.rank[i]!]! * 10;
      if (this.maintained(i)) tenths += COMBAT.maintenance.tenthsPerSecond;
      tenths += UNITS[this.utype[i]!]!.regen;
      if (tenths > 0) this.hp[i] = Math.min(full, this.hp[i]! + Math.max(1, Math.trunc((full * tenths) / 1000)));
    }
  }

  /** Unit `source` of side `by` destroyed something worth `value` Scrap; it may earn a rank. */
  credit(source: number, by: number, value: number): void {
    if (source < 0 || !this.alive[source] || this.team[source] !== by) return;
    this.worth[source]! += value;
    const cost = UNITS[this.utype[source]!]!.cost;
    while (this.rank[source]! < RANK_ELITE && this.worth[source]! * 100 >= cost * COMBAT.veterancy.atPercentOfCost[this.rank[source]! + 1]!) {
      this.promote(source);
    }
  }

  /** Unit i goes up a rank. */
  promote(i: number): void {
    const before = this.maxHp(i);
    this.rank[i]!++;
    this.hp[i]! += this.maxHp(i) - before;
    this.emit(EV_PROMOTED, i, this.utype[i]!, this.team[i]!, this.rank[i]!, 0, 0);
  }

  /** Whether vehicle i, on the move, drives over soldier (or light vehicle) j instead of pushing it aside. */
  private crushes(i: number, j: number): boolean {
    return (
      UNITS[this.utype[i]!]!.crush > 0 &&
      !this.standing[i] &&
      this.foes(this.team[i]!, this.team[j]!) &&
      UNITS[this.utype[j]!]!.armor <= (UNITS[this.utype[i]!]!.crush === 2 ? ARMOR_LIGHT : ARMOR_INFANTRY) &&
      !UNITS[this.utype[j]!]!.uncrushable
    );
  }

  /** Vehicles that crush kill the enemy soldiers they drove over in this update. */
  private crushUnderfoot(): void {
    const { start, items, side } = this.grid;
    const r2 = COMBAT.crush.reach * COMBAT.crush.reach;
    for (let i = 0; i < this.count; i++) {
      if (!this.onMap[i] || !this.alive[i] || UNITS[this.utype[i]!]!.crush === 0 || this.rolling[i]! < COMBAT.crush.minSpeed) continue;
      const bx = this.grid.bucketCoord(this.x[i]!);
      const by = this.grid.bucketCoord(this.y[i]!);
      const hit: number[] = [];
      for (let gy = Math.max(0, by - 1); gy <= Math.min(side - 1, by + 1); gy++) {
        for (let gx = Math.max(0, bx - 1); gx <= Math.min(side - 1, bx + 1); gx++) {
          const b = gy * side + gx;
          for (let k = start[b]!; k < start[b + 1]!; k++) {
            const j = items[k]!;
            if (!this.alive[j] || !this.crushes(i, j)) continue;
            const dx = this.x[j]! - this.x[i]!;
            const dy = this.y[j]! - this.y[i]!;
            if (dx * dx + dy * dy <= r2) hit.push(j);
          }
        }
      }
      hit.sort((a, b) => a - b);
      for (const j of hit) this.kill(j, this.team[i]!, i);
    }
  }

  /** Whether the time until unit i can use its ability again runs: always, but a Sky Crane gets its next Pillbox only at a Helipad. */
  private cools(i: number): boolean {
    return UNITS[this.utype[i]!]!.ability !== 'dropPillbox' || (this.inside[i]! < 0 && this.base!.atPad(i));
  }

  /** The units use their ability (CMD_ABILITY); each kind does its own. */
  useAbility(units: readonly number[], x?: number, y?: number): void {
    const of = (name: string): number[] => units.filter((u) => UNITS[this.utype[u]!]!.ability === name);
    const soldiers = of('digIn');
    // Some still standing: those dig in. All dug in: they get up.
    const down = soldiers.some((u) => !this.dug[u]) ? 1 : 0;
    for (const u of soldiers) {
      if (this.dug[u] === down || this.cool[u]! > 0) continue;
      this.resetOrder(u);
      this.dug[u] = down;
      this.cool[u] = COMBAT.digIn.cooldownTicks;
    }
    for (const u of of('charge')) {
      const id = this.base!.nearestKnownEnemy(this.team[u]!, this.x[u]!, this.y[u]!, COMBAT.charge.seekTiles * F.ONE);
      if (id < 0) continue;
      this.resetOrder(u);
      this.order[u] = ORDER_ATTACK;
      this.orderTarget[u] = this.count + id;
    }
    for (const u of of('overdrive')) {
      const cost = Math.trunc((this.maxHp(u) * COMBAT.overdrive.hpCostPercent) / 100);
      if (this.cool[u]! > 0 || this.hp[u]! <= cost) continue;
      this.drive[u] = COMBAT.overdrive.ticks;
      this.cool[u] = COMBAT.overdrive.cooldownTicks;
    }
    for (const u of of('emp')) {
      if (this.cool[u]! > 0 || this.off[u]! > this.tick) continue;
      this.pulse(u);
      this.cool[u] = COMBAT.emp.cooldownTicks;
    }
    for (const u of of('dropPillbox')) {
      if (this.cool[u] === 0 && this.base!.dropPillbox(u)) this.cool[u] = COMBAT.dropPillbox.cooldownTicks;
    }
    if (x !== undefined && y !== undefined) {
      for (const u of of('burrow')) this.burrow(u, this.clampX(x), this.clampY(y));
      for (const u of of('leap')) {
        if (this.cool[u]! > 0) continue;
        if (this.leapTo(u, this.clampX(x), this.clampY(y))) this.resetOrder(u);
        else if (this.team[u] === PLAYER_TEAM) this.emit(EV_REFUSED, PLACE_NO_GROUND, 0, 0, 0, 0, 0);
      }
    }
    for (const name of ['stim', 'gasTrail'] as const) {
      for (const u of of(name)) {
        if (this.cool[u]! > 0) continue;
        this.drive[u] = COMBAT[name].ticks;
        this.cool[u] = COMBAT[name].cooldownTicks;
      }
    }
  }

  /** Whether `team` has seen the spot (x, y) at any time. */
  private explored(team: number, x: Fixed, y: Fixed): boolean {
    return !this.fogOn || ((this.fogEver[this.map.cellAt(x, y)]! >> this.sideOf[team]!) & 1) === 1;
  }

  /** The spot (x, y) when unit u fits there as its side knows the map, or the nearest one that does close by; or null. */
  private wayOut(u: number, x: Fixed, y: Fixed): [Fixed, Fixed] | null {
    const map = this.viewOf(this.team[u]!);
    const c = map.nearestIn(this.classOf(u), -1, x, y, COMBAT.landingTiles);
    if (c < 0) return null;
    return c === map.cellAt(x, y) ? [x, y] : this.centreOf(c);
  }

  /** Tunnel Boring Machine u goes down here, with whoever is aboard, and comes up at (x, y) after a while. */
  private burrow(u: number, x: Fixed, y: Fixed): void {
    if (this.cool[u]! > 0 || this.off[u]! > this.tick) return;
    const at = this.explored(this.team[u]!, x, y) ? this.wayOut(u, x, y) : null;
    if (!at) {
      if (this.team[u] === PLAYER_TEAM) this.emit(EV_REFUSED, this.explored(PLAYER_TEAM, x, y) ? PLACE_NO_GROUND : PLACE_UNEXPLORED, 0, 0, 0, 0, 0);
      return;
    }
    this.resetOrder(u);
    this.emit(EV_BURROW, u, this.x[u]!, this.y[u]!, 0, this.team[u]!, 0);
    this.drive[u] = COMBAT.burrow.ticks;
    this.cool[u] = COMBAT.burrow.cooldownTicks;
    this.inside[u] = BURIED;
    [this.x[u], this.y[u]] = at;
  }

  /** Unit i comes out of the ground where it is, or beside what was built there meanwhile, and its load gets out. */
  private surface(i: number): void {
    this.inside[i] = -1;
    this.stepOut(i);
    this.base!.getOut(i);
    this.emit(EV_BURROW, i, this.x[i]!, this.y[i]!, 2, this.team[i]!, 0);
  }

  /** Whether unit i is in the air, leaping. */
  private leaping(i: number): boolean {
    return this.drive[i]! > 0 && UNITS[this.utype[i]!]!.ability === 'leap';
  }

  /** Apex Mutant u leaps at (x, y), as far as it can that way, over anything in between. Returns whether there is ground to land on. */
  private leapTo(u: number, x: Fixed, y: Fixed): boolean {
    const { range, ticks, cooldownTicks } = COMBAT.leap;
    const [x0, y0] = [this.x[u]!, this.y[u]!];
    const far = F.distance(x0, y0, x, y);
    if (far > range) {
      x = x0 + Math.trunc(((x - x0) * range) / far);
      y = y0 + Math.trunc(((y - y0) * range) / far);
    }
    const at = this.wayOut(u, x, y);
    if (!at) return false;
    [this.landX[u], this.landY[u]] = at;
    this.hull[u] = A.atan2(at[1] - y0, at[0] - x0);
    this.turret[u] = this.hull[u]!;
    this.drive[u] = Math.max(ticks >> 1, Math.min(ticks, Math.trunc((F.distance(x0, y0, ...at) * ticks) / range)));
    this.cool[u] = cooldownTicks;
    this.emit(EV_LEAP, u, x0, y0, at[0], at[1], this.drive[u]!);
    return true;
  }

  /** An Apex Mutant that goes for a target at (x, y) leaps at it once it is near enough, and lands within reach of it. Returns whether it did. */
  private leapAt(i: number, x: Fixed, y: Fixed): boolean {
    const d = F.distance(this.x[i]!, this.y[i]!, x, y);
    if (this.cool[i]! > 0 || d < COMBAT.leap.from || d > COMBAT.leap.range) return false;
    const short = this.rangeOf(i) >> 1;
    const [lx, ly] = [x - Math.trunc(((x - this.x[i]!) * short) / d), y - Math.trunc(((y - this.y[i]!) * short) / d)];
    // Not of its own accord to where it couldn't walk back from.
    const at = this.wayOut(i, lx, ly);
    return at !== null && this.viewOf(this.team[i]!).region[this.classOf(i)]![this.map.cellAt(...at)] === this.areaOf(i) && this.leapTo(i, lx, ly);
  }

  /** Unit i comes down from a leap: enemy vehicles close by are stunned. */
  private land(i: number): void {
    this.stepOut(i);
    this.vehiclesOff(this.team[i]!, this.x[i]!, this.y[i]!, COMBAT.leap.radius, this.tick + COMBAT.leap.stunTicks);
  }

  /** Vehicles (not aircraft) of `team`'s enemies within `radius` of (x, y) go off until update `until`. */
  private vehiclesOff(team: number, x: Fixed, y: Fixed, radius: number, until: number): void {
    for (let j = 0; j < this.count; j++) {
      if (!this.alive[j] || this.inside[j]! >= 0 || !this.foes(this.team[j]!, team) || !isVehicle(this.utype[j]!) || this.flies(j)) continue;
      if (F.distance(x, y, this.x[j]!, this.y[j]!) <= radius) this.off[j] = Math.max(this.off[j]!, until);
    }
  }

  /** Unit u's pulse: enemy vehicles (not aircraft) and defenses round it go off for a while. */
  private pulse(u: number): void {
    const { radius, ticks } = COMBAT.emp;
    const until = this.tick + ticks;
    this.vehiclesOff(this.team[u]!, this.x[u]!, this.y[u]!, radius, until);
    this.base!.switchOff(this.team[u]!, this.x[u]!, this.y[u]!, radius, until);
    this.emit(EV_PULSE, u, this.x[u]!, this.y[u]!, radius, 0, 0);
  }

  /** What unit i should fire at: what it can hit from here first, then (within `radius` of (cx, cy)) what it can reach. */
  private findTarget(i: number, w: Weapon, cx: Fixed, cy: Fixed, radius: number, hunting: boolean): number {
    const team = this.team[i]!;
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const near = this.nearestInSights(team, xi, yi, w);
    if (near >= 0 && (radius <= w.range || this.within(cx, cy, near, radius))) return near;
    const breaks = World.hitPercent(w, ARMOR_STRUCTURE) > 0;
    if (breaks) {
      // No unit to fire at: buildings in range. On an attack move (or with charges), any
      // building; otherwise only defenses, which would fire back.
      const id = this.base!.buildingInRange(team, xi, yi, w.range, hunting || w.buildingsOnly === 1, (x, y) => this.canReach(i, x, y));
      if (id >= 0) return this.count + id;
    }
    if (radius <= w.range) return -1;
    const far = this.nearestEnemyAt(team, cx, cy, radius, w);
    if (far >= 0) return far;
    if (breaks && hunting) {
      const id = this.base!.buildingInRange(team, xi, yi, radius, true);
      if (id >= 0) return this.count + id;
    }
    return -1;
  }

  /** The enemy unit a friend close to unit i is fighting, when unit i could go and fight it too; or -1. */
  private friendsTarget(i: number, w: Weapon, cx: Fixed, cy: Fixed): number {
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const { start, items, side } = this.grid;
    const reach = Math.ceil(COMBAT.helpRadius / (this.grid.bucketTiles * F.ONE));
    const bx = this.grid.bucketCoord(xi);
    const by = this.grid.bucketCoord(yi);
    let best = -1;
    let bestD = 0;
    const looked = this.looked;
    const look = ++this.looks;
    for (let gy = Math.max(0, by - reach); gy <= Math.min(side - 1, by + reach); gy++) {
      for (let gx = Math.max(0, bx - reach); gx <= Math.min(side - 1, bx + reach); gx++) {
        const b = gy * side + gx;
        for (let k = start[b]!; k < start[b + 1]!; k++) {
          const j = items[k]!;
          if (j === i || !this.alive[j] || this.foes(this.team[j]!, this.team[i]!)) continue;
          const t = this.target[j]!;
          // Many friends fight the same enemy: look at each enemy once.
          if (t < 0 || t >= this.count || looked[t] === look) continue;
          if (F.distance(xi, yi, this.x[j]!, this.y[j]!) > COMBAT.helpRadius) continue;
          looked[t] = look;
          if (!this.canHitUnit(t, this.team[i]!, w)) continue;
          const d = F.distance(xi, yi, this.x[t]!, this.y[t]!) + this.after[t]! * CROWD_DETOUR;
          if (F.distance(cx, cy, this.x[t]!, this.y[t]!) > COMBAT.callRadius || (best >= 0 && (d > bestD || (d === bestD && t >= best)))) continue;
          if (!this.needsMore(this.team[i]!, t)) continue;
          best = t;
          bestD = d;
        }
      }
    }
    return best;
  }

  /** Where a force-firing unit aims: the spot, or the nearest point of the building it was told to fire at. */
  private fireSpot(i: number): [Fixed, Fixed] {
    const t = this.orderTarget[i]!;
    if (this.base && t >= this.count && this.base.standing(t - this.count)) return this.aimPoint(i, t);
    return [this.fireX[i]!, this.fireY[i]!];
  }

  /**
   * Fires a shot of weapon w from (sx, sy) at (ex, ey). `tgt` is a target
   * number, or -1 to hit the spot (force fire). `source` is the unit, or
   * -1 - id for building `id`. A charge (fuse) lands where it is planted.
   */
  launch(sx: Fixed, sy: Fixed, ex: Fixed, ey: Fixed, tgt: number, w: Weapon, team: number, force: number, source: number): void {
    if (this.shellCount >= this.shellImpact.length) return;
    const flight = w.fuse > 0 ? w.fuse : Math.max(1, Math.floor((F.distance(sx, sy, ex, ey) + w.speed - 1) / w.speed));
    if (tgt >= 0 && tgt < this.count && this.flies(tgt)) {
      // Aimed ahead of an aircraft on the move.
      ex = this.clampX(ex + ((A.cos(this.hull[tgt]!) * this.rolling[tgt]! * flight) >> 10));
      ey = this.clampY(ey + ((A.sin(this.hull[tgt]!) * this.rolling[tgt]! * flight) >> 10));
    }
    const s = this.shellCount++;
    this.shellImpact[s] = this.tick + flight;
    this.shellX[s] = ex;
    this.shellY[s] = ey;
    this.shellTarget[s] = tgt;
    this.shellWeapon[s] = w.index;
    this.shellTeam[s] = team;
    this.shellForce[s] = force;
    this.shellSource[s] = source;
    this.shellFromX[s] = sx;
    this.shellFromY[s] = sy;
    this.shellBoost[s] = source >= 0 ? COMBAT.veterancy.damagePercent[this.rank[source]!]! : 100;
    if (source >= 0 && this.perk[source]! & PERK_FIRE) this.shellBoost[s] = Math.trunc((this.shellBoost[s]! * CRATES.firepowerPercent) / 100);
    this.emit(EV_FIRED, source, sx, sy, ex, ey, flight);
  }

  private updateShellsMatch(): void {
    const hit2 = COMBAT.hitRadius * COMBAT.hitRadius;
    let s = 0;
    while (s < this.shellCount) {
      if (this.shellImpact[s]! > this.tick) {
        s++;
        continue;
      }
      const w = WEAPONS[this.shellWeapon[s]!]!;
      const team = this.shellTeam[s]!;
      const tgt = this.shellTarget[s]!;
      // Shots at an aircraft follow it.
      const up = tgt >= 0 && tgt < this.count && this.alive[tgt] === 1 && this.flies(tgt);
      const x = up ? this.x[tgt]! : this.shellX[s]!;
      const y = up ? this.y[tgt]! : this.shellY[s]!;
      const boost = this.shellBoost[s]!;
      if (w.cone > 0) {
        this.spray(s, w);
      } else if (w.pierce > 0) {
        this.pierce(s, w);
      } else if (this.shellForce[s]) {
        // Force fire hits everything at the spot, friend or foe.
        const r = Math.max(w.splash, COMBAT.hitRadius);
        for (let j = 0; j < this.count; j++) {
          if (!this.alive[j] || this.inside[j]! >= 0) continue;
          const dx = this.x[j]! - x;
          const dy = this.y[j]! - y;
          if (dx * dx + dy * dy <= r * r) this.hurtUnit(j, w, boost, team, this.shellSource[s]!);
        }
        this.base!.hitAt(x, y, w, team, boost, this.shellSource[s]!);
      } else {
        let direct = -1;
        if (tgt >= this.count) {
          this.base!.hurtBuilding(tgt - this.count, w, boost, team, this.shellSource[s]!);
          if (w.chain > 0) this.chain(x, y, w, team, -1, this.shellSource[s]!, boost);
        } else if (tgt >= 0 && this.alive[tgt]) {
          const dx = this.x[tgt]! - x;
          const dy = this.y[tgt]! - y;
          if (dx * dx + dy * dy <= hit2) {
            direct = tgt;
            this.hurtUnit(tgt, w, boost, team, this.shellSource[s]!);
            if (w.chain > 0) this.chain(this.x[tgt]!, this.y[tgt]!, w, team, tgt, this.shellSource[s]!, boost);
          }
        }
        if (w.splash > 0) this.splash(x, y, w, team, direct, this.shellSource[s]!, boost);
      }
      if (w.gas > 0) this.layGas(team, x, y, w.gas, w.gasTicks);
      // Remove by moving the last shell into this slot.
      const last = --this.shellCount;
      this.shellImpact[s] = this.shellImpact[last]!;
      this.shellX[s] = this.shellX[last]!;
      this.shellY[s] = this.shellY[last]!;
      this.shellTarget[s] = this.shellTarget[last]!;
      this.shellWeapon[s] = this.shellWeapon[last]!;
      this.shellTeam[s] = this.shellTeam[last]!;
      this.shellForce[s] = this.shellForce[last]!;
      this.shellSource[s] = this.shellSource[last]!;
      this.shellBoost[s] = this.shellBoost[last]!;
      this.shellFromX[s] = this.shellFromX[last]!;
      this.shellFromY[s] = this.shellFromY[last]!;
    }
  }

  /**
   * Shot s is a spray: it hits every enemy in a cone from where it was fired, as
   * far as the weapon reaches, and the building it was aimed at. With Force fire,
   * friends too.
   */
  private spray(s: number, w: Weapon): void {
    const [x0, y0] = [this.shellFromX[s]!, this.shellFromY[s]!];
    const [x, y] = [this.shellX[s]!, this.shellY[s]!];
    const team = this.shellTeam[s]!;
    const source = this.shellSource[s]!;
    const boost = this.shellBoost[s]!;
    const force = this.shellForce[s] === 1;
    const tgt = this.shellTarget[s]!;
    const way = A.atan2(y - y0, x - x0);
    const reach = Math.max(w.range, F.distance(x0, y0, x, y) + COMBAT.hitRadius);
    const { start, items, side } = this.grid;
    const span = Math.ceil(reach / (this.grid.bucketTiles * F.ONE));
    const bx = this.grid.bucketCoord(x0);
    const by = this.grid.bucketCoord(y0);
    const hit: number[] = [];
    for (let gy = Math.max(0, by - span); gy <= Math.min(side - 1, by + span); gy++) {
      for (let gx = Math.max(0, bx - span); gx <= Math.min(side - 1, bx + span); gx++) {
        const b = gy * side + gx;
        for (let k = start[b]!; k < start[b + 1]!; k++) {
          const j = items[k]!;
          if (j === source || !this.alive[j] || (!force && !this.foes(this.team[j]!, team))) continue;
          const dx = this.x[j]! - x0;
          const dy = this.y[j]! - y0;
          const d2 = dx * dx + dy * dy;
          if (d2 > reach * reach) continue;
          // Right at the nozzle, a soldier's own size covers the angle.
          const off = A.diff(way, A.atan2(dy, dx));
          if ((off > w.cone || off < -w.cone) && d2 > this.radius[j]! * this.radius[j]!) continue;
          if (this.clearTo(w, x0, y0, j)) hit.push(j);
        }
      }
    }
    // In unit order, so the result doesn't depend on bucket order.
    hit.sort((a, b) => a - b);
    for (const j of hit) this.hurtUnit(j, w, boost, team, source);
    if (force) this.base!.hitAt(x, y, w, team, boost, source);
    else if (tgt >= this.count) this.base!.hurtBuilding(tgt - this.count, w, boost, team, source);
  }

  /** Shot s is a beam: it goes through every enemy unit on its line, as far as the weapon reaches, and hits the building it was aimed at. With Force fire, friends too. */
  private pierce(s: number, w: Weapon): void {
    const [x0, y0] = [this.shellFromX[s]!, this.shellFromY[s]!];
    const [x, y] = [this.shellX[s]!, this.shellY[s]!];
    const team = this.shellTeam[s]!;
    const source = this.shellSource[s]!;
    const boost = this.shellBoost[s]!;
    const force = this.shellForce[s] === 1;
    const tgt = this.shellTarget[s]!;
    const way = A.atan2(y - y0, x - x0);
    const [c, d] = [A.cos(way), A.sin(way)];
    const reach = Math.max(w.range, F.distance(x0, y0, x, y));
    for (let j = 0; j < this.count; j++) {
      if (j === source || !this.alive[j] || this.inside[j]! >= 0 || (!force && !this.foes(this.team[j]!, team))) continue;
      const dx = this.x[j]! - x0;
      const dy = this.y[j]! - y0;
      const along = (dx * c + dy * d) >> 10;
      const aside = (dy * c - dx * d) >> 10;
      const wide = w.pierce + this.radius[j]!;
      if (along < 0 || along > reach || aside > wide || aside < -wide) continue;
      if (this.clearTo(w, x0, y0, j)) this.hurtUnit(j, w, boost, team, source);
    }
    if (force) this.base!.hitAt(x, y, w, team, boost, source);
    else if (tgt >= this.count) this.base!.hurtBuilding(tgt - this.count, w, boost, team, source);
  }

  /** Enemies of `team` near a hit (except the one hit directly) take part of the damage. */
  private splash(x: Fixed, y: Fixed, w: Weapon, team: number, skip: number, source: number, boost: number): void {
    const r2 = w.splash * w.splash;
    const reach = Math.ceil(w.splash / (this.grid.bucketTiles * F.ONE));
    const { start, items, side } = this.grid;
    const bx = this.grid.bucketCoord(x);
    const by = this.grid.bucketCoord(y);
    // Collect first, then hurt in unit order, so the result doesn't depend on bucket order.
    const hit: number[] = [];
    for (let gy = Math.max(0, by - reach); gy <= Math.min(side - 1, by + reach); gy++) {
      for (let gx = Math.max(0, bx - reach); gx <= Math.min(side - 1, bx + reach); gx++) {
        const b = gy * side + gx;
        for (let k = start[b]!; k < start[b + 1]!; k++) {
          const j = items[k]!;
          if (j === skip || !this.alive[j] || !this.foes(this.team[j]!, team)) continue;
          const dx = this.x[j]! - x;
          const dy = this.y[j]! - y;
          if (dx * dx + dy * dy <= r2) hit.push(j);
        }
      }
    }
    hit.sort((a, b) => a - b);
    for (const j of hit) this.hurtUnit(j, w, Math.trunc((COMBAT.splashPercent * boost) / 100), team, source);
  }

  /** Chain lightning: from a hit at (x, y) it jumps to the nearest enemy close by, and from there on, never to the same one twice. */
  private chain(x: Fixed, y: Fixed, w: Weapon, team: number, first: number, source: number, boost: number): void {
    const hit = [first];
    for (let k = 0; k < w.chain; k++) {
      const j = this.nearestEnemyAt(team, x, y, COMBAT.chain.radius, w, (t) => !hit.includes(t) && this.clearTo(w, x, y, t));
      if (j < 0) return;
      hit.push(j);
      this.emit(EV_ARC, x, y, this.x[j]!, this.y[j]!, 0, 0);
      x = this.x[j]!;
      y = this.y[j]!;
      this.hurtUnit(j, w, Math.trunc((COMBAT.chain.damagePercent * boost) / 100), team, source);
    }
  }

  /** Unit j takes `percent` of weapon w's damage, as its armor allows; `by` is the side that fired. */
  hurtUnit(j: number, w: Weapon, percent: number, by: number, source = -1): void {
    if (!this.alive[j]) return;
    if (source >= 0 && this.foes(this.team[source]!, this.team[j]!)) this.hitBy[j] = source;
    const type = UNITS[this.utype[j]!]!;
    const p = World.hitPercent(w, type.armor);
    if (p <= 0) return;
    let dmg = Math.trunc((w.damage * p * percent) / 10000);
    if (w.type === DMG_BALLISTIC) dmg = Math.trunc((dmg * type.ballisticTaken) / 100);
    if (this.perk[j]! & PERK_ARMOR) dmg = Math.trunc((dmg * CRATES.armorPercent) / 100);
    if (this.dug[j]) dmg = Math.trunc((dmg * 100) / COMBAT.digIn.armorPercent);
    this.wound(j, Math.max(1, dmg), by, source);
    if (w.corrode && this.alive[j]) this.corroded[j] = this.tick + COMBAT.corrode.ticks;
    if (w.slow && this.alive[j]) this.slowed[j] = this.tick + w.slow;
  }

  /** Unit j loses `dmg` HP, more while it is corroded. */
  private wound(j: number, dmg: number, by: number, source: number): void {
    if (this.corroded[j]! > this.tick) dmg = Math.trunc((dmg * COMBAT.corrode.percent) / 100);
    this.fought[j] = this.tick;
    this.hp[j]! -= dmg;
    if (this.hp[j]! <= 0) {
      this.kill(j, by, source);
    } else if (this.team[j] === PLAYER_TEAM) {
      this.emit(EV_ATTACKED, j, this.x[j]!, this.y[j]!, 0, 0, 0);
    }
  }

  /** Unit j takes a Capstone's damage, whatever its armor. */
  strikeUnit(j: number, dmg: number, by: number): void {
    this.wound(j, dmg, by, -1);
  }

  /** Where vehicle or mech j was destroyed, its wreck lies for a while. */
  private leaveWreck(j: number): void {
    // Nor from an aircraft shot down over rock, water or a building.
    if (!isVehicle(this.utype[j]!) || this.inside[j]! >= 0 || (this.flies(j) && this.map.blocked[this.map.cellAt(this.x[j]!, this.y[j]!)])) return;
    if (this.setup.bridges && this.map.rock[this.map.cellAt(this.x[j]!, this.y[j]!)]) return; // it went down with a bridge
    const scrap = Math.trunc((UNITS[this.utype[j]!]!.cost * COMBAT.wrecks.scrapPercent) / 100);
    this.wrecks.set([this.x[j]!, this.y[j]!, this.utype[j]!, this.tick + COMBAT.wrecks.ticks, scrap], this.wreckNext * WRECK_STRIDE);
    this.wreckNext = (this.wreckNext + 1) % MAX_WRECKS;
  }

  /** The nearest wreck to (x, y) within `radius` that player `p` can see: its place in `wrecks`, or -1. */
  nearestWreck(p: number, x: Fixed, y: Fixed, radius: number): number {
    let best = -1;
    let bestD = radius + 1;
    for (let k = 0; k < this.wrecks.length; k += WRECK_STRIDE) {
      if (!this.wrecks[k + 4] || this.wrecks[k + 3]! <= this.tick) continue;
      const d = F.distance(x, y, this.wrecks[k]!, this.wrecks[k + 1]!);
      if (d >= bestD || !this.sees(p, this.wrecks[k]!, this.wrecks[k + 1]!)) continue;
      best = k;
      bestD = d;
    }
    return best;
  }

  /** The wrecks player `viewer` can see (all for -1): WRECK_STRIDE values each. */
  writeWrecks(viewer = -1): Int32Array {
    const out: number[] = [];
    for (let k = 0; k < this.wrecks.length; k += WRECK_STRIDE) {
      if (!this.wrecks[k + 4] || this.wrecks[k + 3]! <= this.tick) continue;
      if (viewer >= 0 && !this.sees(viewer, this.wrecks[k]!, this.wrecks[k + 1]!)) continue;
      for (let v = 0; v < WRECK_STRIDE; v++) out.push(this.wrecks[k + v]!);
    }
    return Int32Array.from(out);
  }

  /** Unit j is destroyed by side `by`, by its unit `source` (or -1). */
  kill(j: number, by: number, source: number): void {
    this.hp[j] = 0;
    this.alive[j] = 0;
    this.target[j] = -1;
    this.emit(EV_DESTROYED, j, this.x[j]!, this.y[j]!, this.utype[j]!, this.team[j]!, 0);
    this.base!.unitLost(j, by);
    this.leaveWreck(j);
    if (UNITS[this.utype[j]!]!.carries > 0) this.base!.getOut(j, by);
    if (this.foes(this.team[j]!, by)) this.credit(source, by, UNITS[this.utype[j]!]!.cost);
  }

  /** Sends units on an attack move to a spot (the computer's side). Not a player command, so not logged. */
  attackMove(units: number[], x: Fixed, y: Fixed): void {
    if (units.length === 0) return;
    this.startGroup([...units].sort((a, b) => a - b), [this.clampX(x), this.clampY(y)], MOVE_ATTACK, 0, 0);
  }

  /** As attackMove, by way of the spots in `spots` (x, y each). */
  attackAlong(units: number[], spots: number[]): void {
    if (units.length > 0) this.startGroup([...units].sort((a, b) => a - b), spots, MOVE_ATTACK, 0, 0);
  }

  /** The spot nearest (x, y), at most `tiles` off, that unit u can get to as its side knows the map; or null. */
  reachable(u: number, x: Fixed, y: Fixed, tiles: number): [Fixed, Fixed] | null {
    const area = this.areaOf(u);
    if (area < 0) return null;
    const c = this.viewOf(this.team[u]!).nearestIn(this.classOf(u), area, this.clampX(x), this.clampY(y), tiles);
    return c < 0 ? null : this.centreOf(c);
  }

  /** Whether unit i stands in an enemy's gas. */
  inFoeGas(i: number): boolean {
    if (this.gasTiles.length === 0) return false;
    for (let p = 0; p < this.sideOf.length; p++) if (this.foes(p, this.team[i]!) && this.gasAt(p, this.x[i]!, this.y[i]!)) return true;
    return false;
  }

  /** Whether unit i could fire at an enemy unit from where it stands. */
  enemyInRange(i: number): boolean {
    const w = WEAPONS[UNITS[this.utype[i]!]!.weapon]!;
    return this.nearestInSights(this.team[i]!, this.x[i]!, this.y[i]!, w) >= 0;
  }

  /** Whether player p sees an armed enemy within `radius` of (x, y). */
  foeNear(p: number, x: Fixed, y: Fixed, radius: number): boolean {
    for (let i = 0; i < this.unitCount; i++) {
      if (!this.alive[i] || this.inside[i]! >= 0 || !this.foes(this.team[i]!, p) || UNITS[this.utype[i]!]!.weapon < 0) continue;
      if (Math.abs(this.x[i]! - x) <= radius && Math.abs(this.y[i]! - y) <= radius && this.sees(p, this.x[i]!, this.y[i]!)) return true;
    }
    return false;
  }

  /** Whether unit i is on a plain move: the computer moves units so only to bring them home, or a scout. */
  onTheMove(i: number): boolean {
    return this.order[i] === ORDER_MOVE;
  }

  /** Whether unit i has no target in range. */
  idleGun(i: number): boolean {
    const t = this.target[i]!;
    return t < 0 || !this.canShoot(i, t);
  }

  /** Unit u fires at building `id` until it is gone, as with Force fire (the computer's side, to break a wall). */
  forceFireAt(u: number, id: number): void {
    this.resetOrder(u);
    this.order[u] = ORDER_FORCE_FIRE;
    this.orderTarget[u] = this.count + id;
    [this.fireX[u], this.fireY[u]] = this.targetSpot(this.count + id);
  }

  /** Unit u guards the spot (x, y) of its own accord: unlike one told to guard, it also joins friends' fights close by. */
  guardSpot(u: number, x: Fixed, y: Fixed): void {
    this.resetOrder(u);
    this.order[u] = ORDER_GUARD;
    this.thenGuard[u] = GUARD_AUTO;
    this.anchorX[u] = x;
    this.anchorY[u] = y;
  }

  // ---- movement ---------------------------------------------------------

  private updateMovement(): void {
    const tank = this.config.tank;
    const size = this.map.width;
    const arrive2 = this.config.squad.arriveRadius * this.config.squad.arriveRadius;
    const half = F.HALF;

    // 1. Push apart from neighbours, from current positions (order-independent).
    this.computeSeparation();
    if (this.mode !== 'stress') this.updateGroups();

    // 2. Drive along the squad's flow field.
    for (let i = 0; i < this.count; i++) {
      this.rolling[i] = 0;
      if (!this.alive[i] || this.inside[i]! >= 0 || (this.base && this.leaping(i))) continue;
      let x = this.x[i]!;
      let y = this.y[i]!;
      let speed = 0;
      const squad = this.squads[this.squadOf[i]!];
      if (!squad) {
        speed = this.steerPlayer(i);
        this.standing[i] = speed === 0 ? 1 : 0;
      } else if (squad.field) {
        const gx = (squad.goal % size) * F.ONE + half;
        const gy = Math.floor(squad.goal / size) * F.ONE + half;
        const dgx = gx - x;
        const dgy = gy - y;
        if (dgx * dgx + dgy * dgy > arrive2) {
          const cell = this.map.cellAt(x, y);
          const d = squad.field.dir[cell]!;
          let tx = gx;
          let ty = gy;
          if (d !== DIR_GOAL && d !== DIR_NONE) {
            const cx = cell % size;
            const cy = (cell - cx) / size;
            tx = (cx + DIR_X[d]!) * F.ONE + half;
            ty = (cy + DIR_Y[d]!) * F.ONE + half;
          }
          const want = A.atan2(ty - y, tx - x);
          this.hull[i] = A.turnToward(this.hull[i]!, want, tank.hullTurnRate);
          const off = A.diff(this.hull[i]!, want);
          // Turn mostly in place when facing well away from the way to go.
          speed = off > 512 || off < -512 ? tank.speed >> 2 : tank.speed;
        }
      }
      this.rolling[i] = speed;
      const h = this.hull[i]!;
      x += ((A.cos(h) * speed) >> 10) + this.pushX[i]!;
      y += ((A.sin(h) * speed) >> 10) + this.pushY[i]!;
      if (this.base && this.flies(i)) {
        this.x[i] = this.clampX(x);
        this.y[i] = this.clampY(y);
        continue;
      }
      this.resolveRocks(x, y, this.radius[i]!, this.map, this.base !== null && this.classOf(i) === HAUL, this.base !== null && this.classOf(i) === SMALL ? this.team[i]! : -1);
      this.x[i] = this.outX;
      this.y[i] = this.outY;
    }
  }

  private computeSeparation(): void {
    const tank = this.config.tank;
    const maxPush = tank.speed;
    const rad = this.radius;
    const { start, items, side } = this.grid;
    for (let i = 0; i < this.count; i++) {
      this.pushX[i] = 0;
      this.pushY[i] = 0;
      if (!this.alive[i] || this.inside[i]! >= 0 || this.dug[i]) continue;
      const xi = this.x[i]!;
      const yi = this.y[i]!;
      const ri = rad[i]!;
      const near = ri + WIDEST;
      const up = this.flies(i);
      const gx0 = this.grid.bucketCoord(xi - near);
      const gx1 = this.grid.bucketCoord(xi + near);
      const gy1 = this.grid.bucketCoord(yi + near);
      let px = 0;
      let py = 0;
      let touching = 0;
      for (let gy = this.grid.bucketCoord(yi - near); gy <= gy1; gy++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const b = gy * side + gx;
          for (let k = start[b]!; k < start[b + 1]!; k++) {
            const j = items[k]!;
            if (j === i) continue;
            const dx = xi - this.x[j]!;
            const dy = yi - this.y[j]!;
            const d2 = dx * dx + dy * dy;
            const minSep = ri + rad[j]!;
            if (d2 >= minSep * minSep) continue;
            if (this.flies(j) !== up || (this.base && (this.leaping(i) || this.leaping(j)))) continue; // one is over the other
            // A vehicle that crushes doesn't push soldiers out of its way, and they don't slow it.
            if (this.base && (this.crushes(i, j) || this.crushes(j, i))) continue;
            touching++;
            const d = F.isqrt(d2);
            const push = (minSep - d) >> 1;
            if (d === 0) {
              // Exactly on top of each other: split along an ID-based direction.
              const a = i < j ? (i * 1237) & 4095 : ((j * 1237) & 4095) + A.HALF_TURN;
              px += (A.cos(a) * push) >> 10;
              py += (A.sin(a) * push) >> 10;
            } else {
              px += Math.trunc((dx * push) / d);
              py += Math.trunc((dy * push) / d);
            }
          }
        }
      }
      if (this.base && touching > 2) {
        // In a crowd, pushes from many sides at once would add up to more than the overlap: it would bounce.
        px = Math.trunc((px * 2) / touching);
        py = Math.trunc((py * 2) / touching);
      }
      this.pushX[i] = px > maxPush ? maxPush : px < -maxPush ? -maxPush : px;
      this.pushY[i] = py > maxPush ? maxPush : py < -maxPush ? -maxPush : py;
    }
  }

  /** How fast each unit drove in this update (sub-tiles), for crushing. */
  private readonly rolling: Int32Array;
  private outX = 0;
  private pulledIn = 0;
  private outY = 0;

  /** Moves a circle of radius r out of rock tiles (with `haul`, out of rough ground too) and inside the map edge; result in outX, outY. For a soldier, `soldierOf` is its side: enemy fences keep it out. */
  private resolveRocks(x: Fixed, y: Fixed, r: Fixed, map: TileMap = this.map, haul = false, soldierOf = -1): void {
    const { width, blocked, ground } = map;
    const right = F.fromInt(this.map.width) - r;
    const bottom = F.fromInt(this.map.height) - r;
    x = x < r ? r : x > right ? right : x;
    y = y < r ? r : y > bottom ? bottom : y;
    const r2 = r * r;
    const tx0 = (x - r) >> F.FRACTION_BITS;
    const tx1 = (x + r) >> F.FRACTION_BITS;
    const ty0 = (y - r) >> F.FRACTION_BITS;
    const ty1 = (y + r) >> F.FRACTION_BITS;
    if (r <= F.ONE && (soldierOf < 0 || !this.base!.fenced) && !map.near[(y >> F.FRACTION_BITS) * width + (x >> F.FRACTION_BITS)]) {
      this.outX = x;
      this.outY = y;
      return;
    }
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const c = ty * width + tx;
        if (!blocked[c] && !(haul && ground.kind[c] === ROUGH) && !(soldierOf >= 0 && this.base!.fencedOff(c, soldierOf))) continue;
        const left = tx << F.FRACTION_BITS;
        const top = ty << F.FRACTION_BITS;
        const right = left + F.ONE;
        const bottom = top + F.ONE;
        const cx = x < left ? left : x > right ? right : x;
        const cy = y < top ? top : y > bottom ? bottom : y;
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        if (d2 === 0) {
          // Centre inside the rock tile: leave by the nearest side.
          const outL = x - left + r;
          const outR = right - x + r;
          const outT = y - top + r;
          const outB = bottom - y + r;
          const m = Math.min(outL, outR, outT, outB);
          if (m === outL) x = left - r;
          else if (m === outR) x = right + r;
          else if (m === outT) y = top - r;
          else y = bottom + r;
        } else {
          const d = F.isqrt(d2);
          const push = r - d;
          x += Math.trunc((dx * push) / d) + (dx > 0 ? 1 : dx < 0 ? -1 : 0);
          y += Math.trunc((dy * push) / d) + (dy > 0 ? 1 : dy < 0 ? -1 : 0);
        }
      }
    }
    this.outX = x;
    this.outY = y;
  }

  // ---- player orders (play mode) ----------------------------------------

  /** Applies one player command now. The worker calls this at the start of an update. */
  applyCommand(cmd: Command): void {
    const from = this.eventCount;
    this.applyOne(cmd);
    // Keep its events for the next update's snapshot.
    for (let k = from * EVENT_STRIDE; k < this.eventCount * EVENT_STRIDE; k++) this.commandEvents.push(this.events[k]!);
  }

  private commandEvents: number[] = [];

  private applyOne(cmd: Command): void {
    this.commandLog.push({ tick: this.tick, command: cmd });
    if (this.base?.players[PLAYER_TEAM]!.out) return; // watching an ally fight on
    const units: number[] = [];
    for (const u of cmd.units ?? []) {
      if (!Number.isInteger(u) || u < 0 || u >= this.count) continue;
      if (this.squadOf[u]! >= 0 || !this.alive[u] || units.includes(u)) continue;
      if (this.base && (this.team[u] !== PLAYER_TEAM || this.inside[u]! >= 0)) continue;
      units.push(u);
    }
    // Dug-in soldiers get up for any order that could move them.
    if (cmd.kind !== CMD_STOP && cmd.kind !== CMD_GUARD && cmd.kind !== CMD_ABILITY && cmd.kind !== CMD_GARRISON && cmd.kind !== CMD_PAUSE) for (const u of units) this.dug[u] = 0;
    if ((cmd.kind >= CMD_BUILD && cmd.kind <= CMD_REPAIR) || (cmd.kind >= CMD_GARRISON && cmd.kind <= CMD_MEND)) {
      units.sort((a, b) => a - b);
      this.base?.command(cmd, units);
      return;
    }
    if (cmd.kind === CMD_ABILITY && cmd.target !== undefined) {
      // A Capstone's strike needs a spot, a Capacitor Bank's Surge has none.
      if (cmd.x !== undefined && cmd.y !== undefined) this.base?.commandStrike(cmd.target, this.clampX(cmd.x), this.clampY(cmd.y));
      else if (this.base?.buildings[cmd.target]?.owner === PLAYER_TEAM) this.base.startSurge(cmd.target);
      return;
    }
    if (units.length === 0) return;
    units.sort((a, b) => a - b);

    switch (cmd.kind) {
      case CMD_ABILITY:
        if (this.base) this.useAbility(units, cmd.x, cmd.y);
        break;
      case CMD_STOP:
        for (const u of units) this.resetOrder(u);
        break;
      case CMD_GUARD:
        for (const u of units) {
          this.resetOrder(u);
          this.order[u] = ORDER_GUARD;
          this.anchorX[u] = this.x[u]!;
          this.anchorY[u] = this.y[u]!;
        }
        break;
      case CMD_SCATTER: {
        // Each unit drives away from the group's centre, give or take 45 degrees;
        // a unit at the centre (or alone) picks any direction.
        const dist = this.config.orders.scatterDistance;
        let cx = 0;
        let cy = 0;
        for (const u of units) {
          cx += this.x[u]!;
          cy += this.y[u]!;
        }
        cx = Math.trunc(cx / units.length);
        cy = Math.trunc(cy / units.length);
        for (const u of units) {
          const dx = this.x[u]! - cx;
          const dy = this.y[u]! - cy;
          const away = units.length > 1 && (dx !== 0 || dy !== 0);
          const base = away ? A.atan2(dy, dx) : this.rng.nextInt(A.TURN);
          this.resetOrder(u);
          // Try a few directions until one lands on open ground.
          for (let attempt = 0; attempt < 6; attempt++) {
            const spread = away ? this.rng.nextInt(A.TURN >> 2) - (A.TURN >> 3) : 0;
            const a = A.wrap(base + spread + attempt * (A.TURN / 6));
            const px = this.clampX(this.x[u]! + ((A.cos(a) * dist) >> 10));
            const py = this.clampY(this.y[u]! + ((A.sin(a) * dist) >> 10));
            if (!this.flies(u) && !this.viewOf(this.team[u]!).reachable[this.map.cellAt(px, py)]) continue;
            // Drives straight unless rock is in the way; then it follows a route.
            this.startLeg(u, px, py, px, py, MOVE_NORMAL);
            break;
          }
        }
        break;
      }
      case CMD_ATTACK: {
        if (this.base && cmd.building !== undefined) {
          // Attack a building: armed units only.
          const id = cmd.building;
          if (!Number.isInteger(id) || !this.base.buildings[id] || !this.base.known(id, PLAYER_TEAM) || this.base.isWall(id)) return;
          if (!this.base.targetable(id, PLAYER_TEAM)) {
            // Destroyed without the player seeing it: go and look.
            const [x, y] = this.base.middle(id);
            if (this.base.remembered(id)) this.attackMove(units, x, y);
            return;
          }
          for (const u of units) {
            if (UNITS[this.utype[u]!]!.weapon < 0) continue;
            this.resetOrder(u);
            this.order[u] = ORDER_ATTACK;
            this.orderTarget[u] = this.count + id;
          }
          break;
        }
        const t = cmd.target ?? -1;
        if (!Number.isInteger(t) || t < 0 || t >= this.count || !this.alive[t]) return;
        if (this.base && this.team[t] !== PLAYER_TEAM && !this.sees(PLAYER_TEAM, this.x[t]!, this.y[t]!)) return;
        for (const u of units) {
          if (u === t) continue;
          this.resetOrder(u);
          if (!this.foes(this.team[t]!, this.team[u]!)) {
            // Escort: guard around a friendly unit.
            this.order[u] = ORDER_GUARD;
            this.anchorUnit[u] = t;
            this.anchorX[u] = this.x[t]!;
            this.anchorY[u] = this.y[t]!;
          } else if (!this.base || UNITS[this.utype[u]!]!.weapon >= 0) {
            this.order[u] = ORDER_ATTACK;
            this.orderTarget[u] = t;
          }
        }
        break;
      }
      case CMD_FORCE_FIRE: {
        const fx = this.clampX(cmd.x ?? 0);
        const fy = this.clampY(cmd.y ?? 0);
        const at = this.base ? this.whatStandsAt(fx, fy) : -1;
        for (const u of units) {
          // Units without a weapon carry on with what they were doing.
          if (this.base && UNITS[this.utype[u]!]!.weapon < 0) continue;
          this.resetOrder(u);
          this.order[u] = ORDER_FORCE_FIRE;
          this.fireX[u] = fx;
          this.fireY[u] = fy;
          this.orderTarget[u] = at;
        }
        break;
      }
      case CMD_MOVE:
      case CMD_WAYPOINTS: {
        const raw = cmd.kind === CMD_MOVE ? [cmd.x ?? 0, cmd.y ?? 0] : (cmd.points ?? []);
        const spots: number[] = [];
        for (let k = 0; k + 1 < raw.length && spots.length < 64; k += 2) {
          spots.push(this.clampX(raw[k]!), this.clampY(raw[k + 1]!));
        }
        if (spots.length === 0) return;
        const mode = cmd.mode === MOVE_ATTACK || cmd.mode === MOVE_FORCE ? cmd.mode : 0;
        const loop = cmd.kind === CMD_WAYPOINTS && cmd.loop === 1 && spots.length >= 4 ? 1 : 0;
        // A patrol deals with the enemies it meets before it goes on.
        const how = loop && mode === MOVE_NORMAL ? MOVE_ATTACK : mode;
        this.startGroup(units, spots, how, loop, cmd.kind === CMD_MOVE && cmd.thenGuard === 1 ? 1 : 0);
        break;
      }
    }
  }

  /** Puts a new unit in the first free slot; returns its number, or -1 when the match is full. */
  addUnit(team: number, type: number, x: Fixed, y: Fixed): number {
    for (let i = 0; i < this.count; i++) {
      if (this.alive[i]) continue;
      const cx = this.clampX(x);
      const cy = this.clampY(y);
      this.x[i] = cx;
      this.y[i] = cy;
      this.hull[i] = 0;
      this.turret[i] = 0;
      this.utype[i] = type;
      this.hp[i] = this.maxHp(i);
      this.radius[i] = UNITS[type]!.radius;
      this.hitBy[i] = -1;
      this.worth[i] = 0;
      this.rank[i] = 0;
      this.dug[i] = 0;
      this.drive[i] = 0;
      this.cool[i] = 0;
      this.fought[i] = this.tick;
      this.inside[i] = -1;
      this.corroded[i] = 0;
      this.off[i] = 0;
      this.slowed[i] = 0;
      this.perk[i] = 0;
      this.target2[i] = -1;
      this.reload2[i] = 0;
      this.alive[i] = 1;
      this.team[i] = team;
      this.squadOf[i] = -1;
      this.target[i] = -1;
      this.reload[i] = this.config.tank.reloadTicks;
      this.respawn[i] = 0;
      this.pushX[i] = 0;
      this.pushY[i] = 0;
      this.seenX[i] = cx;
      this.seenY[i] = cy;
      this.blocked[i] = 0;
      this.dodge[i] = 0;
      this.jam[i] = 0;
      this.standing[i] = 0;
      this.flank[i] = 0;
      this.press[i] = 0;
      this.resetOrder(i);
      this.base?.resetUnit(i);
      return i;
    }
    return -1;
  }

  /** Sends one unit to a spot (a new unit heading for its rally point). Not a player command, so not logged. */
  moveUnit(u: number, x: Fixed, y: Fixed): void {
    this.startGroup([u], [this.clampX(x), this.clampY(y)], MOVE_NORMAL, 0, 0);
  }

  // ---- saving ------------------------------------------------------------------

  /** The whole rules state, as plain JSON-ready data. Call between updates. */
  saveState(): WorldSave {
    return {
      format: SAVE_FORMAT,
      seed: this.seed,
      mode: this.mode,
      count: this.count,
      factions: [...this.factions],
      tick: this.tick,
      checksum: this.checksum(),
      world: pack(this, WORLD_SKIP),
      rng: this.rng.seed,
      routes: this.routes.map((r, k) => ({ ...r.saveEntries(this.parked[k]!), builds: r.builds })),
      squads: this.squads.map((s) => ({
        team: s.team,
        goal: s.goal,
        field: s.field ? s.field.goal : -1,
        pendingGoal: s.pendingGoal,
        retargetAt: s.retargetAt,
      })),
      moveGroups: this.moveGroups.map((g) => (g ? { ...g, members: [...g.members], want: [...g.want], stops: [...g.stops] } : null)),
      commandEvents: [...this.commandEvents],
      base: this.base ? this.base.saveState() : null,
      setup: { ...this.setup, armies: [[...this.setup.armies[0]], [...this.setup.armies[1]]] },
    };
  }

  /** A world that carries on from a save. Throws if the save does not fit. */
  static fromSave(save: WorldSave): World {
    if (save.format !== SAVE_FORMAT) throw new Error(`save format ${save.format} is not ${SAVE_FORMAT}`);
    const map = MAPS[save.setup.map] ?? MAPS[0]!;
    const config = save.mode === 'match' ? matchConfig(CONFIG, map) : CONFIG;
    const w = new World(save.seed, save.count, save.mode, config, save.factions, save.setup);
    w.loadState(save);
    return w;
  }

  private loadState(save: WorldSave): void {
    unpack(this, save.world);
    this.rng.restore(save.rng);
    this.gasTiles = [];
    this.gas.forEach((until, k) => {
      if (until > 0) this.gasTiles.push(k);
    });
    // Routes are rebuilt from the map as it was saved, with the same use history.
    if (this.base && save.base) {
      this.base.loadState(save.base);
      this.base.drawMap(this.map);
    }
    for (let k = 0; k < this.views.length; k++) {
      if (this.fogOn) this.base!.drawView(this.views[k]!, k);
      const saved = save.routes[k];
      if (!saved) continue;
      this.parked[k] = this.routes[k]!.restoreEntries(saved, saved.builds);
      this.markParked(k);
    }
    this.squads.length = 0;
    for (const s of save.squads) {
      const field = s.field < 0 ? null : (this.routes[0]!.get(s.field, -1) ?? this.routes[0]!.buildLoose(s.field));
      this.squads.push({ team: s.team, goal: s.goal, field, pendingGoal: s.pendingGoal, retargetAt: s.retargetAt });
    }
    this.moveGroups.length = 0;
    for (const g of save.moveGroups) this.moveGroups.push(g ? { ...g, members: [...g.members], want: [...g.want], stops: [...g.stops] } : null);
    this.commandEvents = [...save.commandEvents];
    this.eventCount = 0;
  }

  /** Buildings went up or came down: units standing where one rose step out. */
  mapChanged(): void {
    for (let i = 0; i < this.count; i++) if (this.alive[i] && this.inside[i]! < 0) this.stepOut(i);
  }

  /** The map as player `team`'s side knows it. */
  viewOf(team: number): TileMap {
    return this.views[this.fogOn ? this.sideOf[team]! : 0]!;
  }

  /**
   * `side` learned of a change to the buildings (without fog: anything
   * changed). Its routes are planned again, and its groups whose way or
   * destination changed head for the nearest ground they know they can reach.
   */
  viewChanged(side: number): void {
    if (!this.base || (!this.fogOn && side > 0)) return; // still setting up, or one map for all
    const k = this.fogOn ? side : 0;
    if (this.fogOn) this.base.drawView(this.views[k]!, side);
    this.routes[k]!.reset();
    for (let g = 0, n = this.moveGroups.length; g < n; g++) {
      const lead = this.moveGroups[g]?.members[0];
      if (lead !== undefined && (!this.fogOn || this.sideOf[this.team[lead]!] === side)) this.replan(g);
    }
  }

  /** Moves a unit that a building rose on, or that no longer fits where it stands, to the nearest ground that fits it. */
  private stepOut(i: number): void {
    const cls = this.classOf(i);
    if (this.map.region[cls]![this.map.cellAt(this.x[i]!, this.y[i]!)]! >= 0) return;
    let c = this.map.split ? -1 : this.map.nearestIn(cls, this.map.mainRegion[cls]!, this.x[i]!, this.y[i]!, 4);
    if (c < 0) c = this.map.nearestIn(cls, -1, this.x[i]!, this.y[i]!);
    if (c < 0) return;
    const [x, y] = this.centreOf(c);
    this.resolveRocks(x, y, this.radius[i]!);
    this.x[i] = this.outX;
    this.y[i] = this.outY;
  }

  /** Starts group g again from where it stands if the map changed under its route. */
  private replan(g: number): void {
    const grp = this.moveGroups[g];
    if (!grp) return;
    const members = grp.members.filter((u) => this.alive[u] && this.groupOf[u] === g);
    if (members.length === 0) return;
    const map = this.viewOf(this.team[members[0]!]!);
    const lead = map.cellAt(grp.ax, grp.ay);
    const area = map.region[grp.cls]![lead]!;
    let same = area >= 0 && members.every((u) => this.areaOf(u) === map.region[this.classOf(u)]![lead]);
    if (same) {
      const stops = this.stopsFor(map, grp.want, grp.cls, area);
      same = stops.every((v, k) => v === grp.stops[k]);
    }
    if (same) return;
    const at = grp.index * 2;
    const want = grp.loop ? [...grp.want.slice(at), ...grp.want.slice(0, at)] : grp.want.slice(at);
    const o = this.order[members[0]!]!;
    const mode = o === ORDER_ATTACK_MOVE ? MOVE_ATTACK : o === ORDER_FORCE_MOVE ? MOVE_FORCE : MOVE_NORMAL;
    this.startGroup(members, want, mode, grp.loop, this.thenGuard[members[0]!]!);
  }

  /** Size class of unit i for routes: whether it needs a gap of two tiles, whether rough ground stops it, and whether it flies. */
  classOf(i: number): number {
    return this.radius[i]! > F.HALF || this.flies(i) ? this.classOfType(this.utype[i]!) : SMALL;
  }

  /** The same for a unit type. HAUL only where the map has rough ground: elsewhere harvesters go where tanks go. */
  classOfType(type: number): number {
    const u = UNITS[type]!;
    if (u.armor === ARMOR_AIR) return AIR;
    if (type > 0 && u.radius <= F.HALF) return SMALL;
    return this.map.ground.hasRough && u.role === 'harvester' && !u.rough ? HAUL : WIDE;
  }

  /** The connected area unit i stands in (or the nearest one), as its side knows the map, or -1. */
  areaOf(i: number): number {
    const cls = this.classOf(i);
    const map = this.viewOf(this.team[i]!);
    const c = map.nearestIn(cls, -1, this.x[i]!, this.y[i]!);
    return c < 0 ? -1 : map.region[cls]![c]!;
  }

  private centreOf(c: number): [Fixed, Fixed] {
    const cx = c % this.map.width;
    return [F.fromInt(cx) + F.HALF, F.fromInt((c - cx) / this.map.width) + F.HALF];
  }

  /** The unit or building the player knows of at a spot, as a target number, or -1. */
  private whatStandsAt(x: Fixed, y: Fixed): number {
    const id = this.map.building[this.map.cellAt(x, y)]!;
    if (id >= 0 && this.base!.known(id, PLAYER_TEAM)) return this.count + id;
    let best = -1;
    let bestD = COMBAT.hitRadius + 1;
    for (let j = 0; j < this.count; j++) {
      if (!this.alive[j] || this.inside[j]! >= 0 || !(this.team[j] === PLAYER_TEAM || this.sees(PLAYER_TEAM, this.x[j]!, this.y[j]!))) continue;
      const d = F.distance(x, y, this.x[j]!, this.y[j]!);
      if (d < bestD) {
        best = j;
        bestD = d;
      }
    }
    return best;
  }

  /** Notes the tiles where units stand still, so routes can lead round a crowd that blocks the way. */
  private findParked(): void {
    for (let k = 0; k < this.views.length; k++) this.findParkedFor(k);
  }

  /** With fog, side k takes no notice of enemies it can't see. */
  private findParkedFor(k: number): void {
    const seen = new Set<number>();
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i] || !this.standing[i] || this.inside[i]! >= 0 || this.flies(i)) continue;
      if (this.fogOn && this.sideOf[this.team[i]!] !== k && !this.sideSees(k, this.x[i]!, this.y[i]!)) continue;
      const half = this.radius[i]! >> 1;
      const c0 = this.map.cellAt(this.x[i]! - half, this.y[i]! - half);
      const c1 = this.map.cellAt(this.x[i]! + half, this.y[i]! + half);
      const size = this.map.width;
      for (let c = c0; c <= c1; c += size) for (let n = c; n % size <= c1 % size; n++) {
        seen.add(n);
        if (n % size === size - 1) break;
      }
    }
    const now = [...seen].sort((a, b) => a - b);
    // The same tiles as before: keep the list, so routes built with it stay good.
    const last = this.parked[k]!;
    if (now.length === last.length && now.every((c, n) => c === last[n])) return;
    this.parked[k] = now.length === 0 ? NONE_PARKED : now;
    this.markParked(k);
  }

  private markParked(k: number): void {
    const map = this.parkedMap[k]!;
    map.fill(0);
    for (const c of this.parked[k]!) map[c] = 1;
  }

  /** A bridge fell: from now on ground cut off from the rest is somewhere to be, too. */
  splitMap(): void {
    this.map.split = true;
    for (const v of this.views) v.split = true;
  }

  /** The wrecks on these tiles are gone. */
  clearWrecks(cells: ReadonlySet<number>): void {
    for (let k = 0; k < this.wrecks.length; k += WRECK_STRIDE) if (this.wrecks[k + 4] && cells.has(this.map.cellAt(this.wrecks[k]!, this.wrecks[k + 1]!))) this.wrecks[k + 4] = 0;
  }

  /** Whether unit i was told to fire at a spot on one of these tiles. */
  firesInto(i: number, cells: ReadonlySet<number>): boolean {
    return this.orderTarget[i]! < 0 && cells.has(this.map.cellAt(this.fireX[i]!, this.fireY[i]!));
  }

  /** Sub-tiles per update for unit i. */
  private speedOf(i: number): number {
    const t = this.utype[i]!;
    if (t === 0) return this.config.tank.speed;
    return Math.trunc((UNITS[t]!.speed * this.paceOf(i)) / 100);
  }

  resetOrder(i: number): void {
    this.order[i] = ORDER_IDLE;
    this.target[i] = -1;
    this.goal[i] = -1;
    this.pass[i] = 0;
    this.anchorUnit[i] = -1;
    this.orderTarget[i] = -1;
    this.thenGuard[i] = 0;
    this.stuck[i] = 0;
    this.lastDist[i] = 0;
    this.slack[i] = this.config.orders.stuckRadius;
    // Leaves its moving group; the group drops it at its next update.
    this.groupOf[i] = -1;
    this.offX[i] = 0;
    this.offY[i] = 0;
  }

  /**
   * Moves units as a formation. A leader point follows the route through the
   * stops; each unit keeps its own place beside it, so every unit has its own
   * lane, parallel to the others, and the group never funnels into one line or
   * crosses itself. Places follow how the units already stand, so nobody has to
   * cut across the group to reach theirs.
   */
  private startGroup(units: number[], want: number[], mode: number, loop: number, thenGuard: number): void {
    // Units walled off from each other can't share a route: one group for each area they stand in.
    const parts = new Map<number, number[]>();
    const add = (key: number, u: number): void => {
      const list = parts.get(key);
      if (list) list.push(u);
      else parts.set(key, [u]);
    };
    for (const u of units) if (this.classOf(u) === WIDE) add(this.areaOf(u), u);
    const wide = [...parts.entries()];
    const cells = this.map.width * this.map.height;
    const view = this.viewOf(this.team[units[0]!]!);
    for (const u of units) {
      const cls = this.classOf(u);
      if (cls === WIDE) continue;
      const area = this.areaOf(u);
      if (area < 0) continue;
      if (cls === HAUL || cls === AIR) {
        // Harvesters may need another way than the rest, and aircraft need none.
        add((cls === AIR ? 3 : 2) * cells + area, u);
        continue;
      }
      // Soldiers join the largest group of vehicles on the same ground.
      let host = -1;
      let most = 0;
      for (const [a, list] of wide) {
        if (a < 0 || view.region[SMALL][a] !== area) continue;
        const tanks = list.reduce((k, v) => k + (this.classOf(v) === WIDE ? 1 : 0), 0);
        if (tanks > most) {
          most = tanks;
          host = a;
        }
      }
      add(host >= 0 ? host : cells + area, u);
    }
    for (const [key, list] of parts) {
      const cls = key >= cells || key < 0 ? this.classOf(list[0]!) : WIDE;
      const area = key >= cells ? key % cells : key;
      if (area < 0) continue;
      for (const near of this.together(list.sort((a, b) => a - b), want)) this.startPart(near, want, mode, loop, thenGuard, cls, area, list.length);
    }
  }

  /**
   * Units spread over the map don't wait for each other: those that stand close
   * together make up a group each, starting with the ones nearest to the first
   * stop. How close is close grows with the army, so one formation stays whole.
   */
  private together(units: number[], want: readonly number[]): number[][] {
    const { groupReach, formationSpacing } = this.config.orders;
    const reach = groupReach + ((this.columns(units.length) * formationSpacing * 3) >> 1);
    const groups: number[][] = [];
    let rest = units;
    while (rest.length > 0) {
      let first = rest[0]!;
      let bestD = -1;
      for (const u of rest) {
        const d = F.distance(this.x[u]!, this.y[u]!, want[0]!, want[1]!);
        if (bestD < 0 || d < bestD) {
          first = u;
          bestD = d;
        }
      }
      const [x, y] = [this.x[first]!, this.y[first]!];
      const close = (u: number): boolean => F.distance(this.x[u]!, this.y[u]!, x, y) <= reach;
      groups.push(rest.filter(close));
      rest = rest.filter((u) => !close(u));
    }
    return groups;
  }

  /** How many units stand side by side in a formation of n. */
  private columns(n: number): number {
    let cols = 1;
    while (cols * cols < n) cols++;
    return cols;
  }

  /** Ordered stops moved to the nearest ground in an area, a unit's width from rock. */
  private stopsFor(map: TileMap, want: readonly number[], cls: number, area: number): number[] {
    const stops: number[] = [];
    for (let k = 0; k + 1 < want.length; k += 2) stops.push(...this.spotIn(map, cls, area, want[k]!, want[k + 1]!));
    return stops;
  }

  /** (x, y) if it is in the area, else the middle of the area's nearest tile; a unit's width from rock. */
  private spotIn(map: TileMap, cls: number, area: number, x: Fixed, y: Fixed): [Fixed, Fixed] {
    const c = map.nearestIn(cls, area, x, y);
    if (c !== map.cellAt(x, y)) [x, y] = this.centreOf(c);
    return this.roomy(map, x, y, cls);
  }

  private startPart(
    units: number[],
    want: readonly number[],
    mode: number,
    loop: number,
    thenGuard: number,
    cls: number,
    area: number,
    /** How many units got the order, this group and the others with it. */
    total: number,
  ): void {
    const n = units.length;
    const gap = this.config.orders.formationSpacing;
    // Stops keep a unit's width from rock, the same as the leader point, so it can reach them.
    const map = this.viewOf(this.team[units[0]!]!);
    const stops = this.stopsFor(map, want, cls, area);
    const cols = this.columns(n);
    // Rows from the front (top of the map) back, then left to right in each row.
    const byRow = [...units].sort((a, b) => this.y[a]! - this.y[b]! || a - b);
    const rows = Math.ceil(n / cols);
    for (let r = 0; r < rows; r++) {
      const row = byRow.slice(r * cols, (r + 1) * cols).sort((a, b) => this.x[a]! - this.x[b]! || a - b);
      row.forEach((u, c) => {
        this.resetOrder(u);
        this.offX[u] = ((2 * c - (row.length - 1)) * gap) >> 1;
        this.offY[u] = ((2 * r - (rows - 1)) * gap) >> 1;
      });
    }
    // The leader point starts in the middle of the group.
    let cx = 0;
    let cy = 0;
    for (const u of units) {
      cx += this.x[u]!;
      cy += this.y[u]!;
    }
    const start = this.spotIn(map, cls, area, this.clampX(Math.trunc(cx / n)), this.clampY(Math.trunc(cy / n)));
    let g = this.moveGroups.indexOf(null);
    if (g < 0) g = this.moveGroups.length;
    this.moveGroups[g] = {
      members: [...units],
      cls,
      want: [...want],
      stops,
      index: 0,
      loop,
      ax: start[0],
      ay: start[1],
      done: 0,
      speed: 0,
      waited: 0,
      hx: 0,
      hy: 0,
    };
    // A crowd can't all reach their exact places: the bigger the formation, the
    // farther from its place a blocked unit may stop and still count as arrived.
    // Groups with the same order share the spot, so all of them count.
    const slack = this.config.orders.stuckRadius + ((this.columns(total) * gap) >> 1);
    const order = mode === MOVE_ATTACK ? ORDER_ATTACK_MOVE : mode === MOVE_FORCE ? ORDER_FORCE_MOVE : ORDER_MOVE;
    for (const u of units) {
      this.order[u] = order;
      this.groupOf[u] = g;
      this.thenGuard[u] = thenGuard;
      this.slack[u] = slack;
      if (mode === MOVE_FORCE) this.target[u] = -1;
      this.destX[u] = this.clampX(start[0] + this.offX[u]!);
      this.destY[u] = this.clampY(start[1] + this.offY[u]!);
    }
  }

  /** Advances each group's leader point along its route, waiting for stragglers. */
  private updateGroups(): void {
    const orders = this.config.orders;
    this.leadLeft.length = this.moveGroups.length;
    for (let g = 0; g < this.moveGroups.length; g++) {
      const grp = this.moveGroups[g];
      if (!grp) continue;
      grp.members = grp.members.filter((u) => this.alive[u] && this.groupOf[u] === g);
      if (grp.members.length === 0) {
        this.moveGroups[g] = null;
        continue;
      }
      grp.speed = 0;
      if (grp.done) continue;
      this.leadLeft[g] = grp.cls === AIR ? -1 : this.routeLeft(grp, grp.ax, grp.ay, grp.cls);
      // Members fighting on an attack move, or far from their place, hold the group up.
      let behind = 0;
      for (const u of grp.members) {
        const [tx, ty] = this.placeOf(u, grp);
        if (
          (this.order[u] === ORDER_ATTACK_MOVE && this.target[u]! >= 0) ||
          (F.distance(this.x[u]!, this.y[u]!, tx, ty) > orders.groupLagDistance + this.pulledIn && !this.isAhead(u, grp, tx, ty))
        ) {
          behind++;
        }
      }
      // A patrol waits until its members have dealt with every enemy they met, unless nobody gets to fire.
      if (grp.loop) {
        const fighting = grp.members.filter((u) => this.order[u] === ORDER_ATTACK_MOVE && this.target[u]! >= 0);
        if (fighting.some((u) => this.reload[u]! > 0)) grp.waited = 0;
        if (fighting.length > 0 && grp.waited < COMBAT.patrol.giveUpTicks) {
          grp.waited++;
          continue;
        }
      }
      // Aircraft fly as fast as the slowest of them.
      let speed = grp.cls === AIR ? grp.members.reduce((least, u) => Math.min(least, this.speedOf(u)), 4096) : orders.groupSpeed;
      // A group all in Overdrive or on Stim moves faster together.
      const pace = grp.cls === AIR ? 100 : grp.members.reduce((least, u) => Math.min(least, this.paceOf(u)), 1000);
      if (pace > 100) speed = Math.trunc((speed * pace) / 100);
      if (behind * 4 > grp.members.length) speed = 0;
      else if (behind * 8 > grp.members.length) speed >>= 1;
      // Never wait forever for a unit that is stuck: after a while, go on slowly.
      if (speed === 0) {
        grp.waited++;
        if (grp.waited > orders.groupWaitTicks) speed = orders.groupSpeed >> 2;
      } else {
        grp.waited = 0;
      }
      if (speed === 0) continue;

      const sx = grp.stops[grp.index * 2]!;
      const sy = grp.stops[grp.index * 2 + 1]!;
      const d = F.distance(grp.ax, grp.ay, sx, sy);
      if (d <= Math.max(speed, orders.arriveRadius)) {
        grp.ax = sx;
        grp.ay = sy;
        if ((grp.index + 1) * 2 < grp.stops.length) grp.index++;
        else if (grp.loop) grp.index = 0;
        else grp.done = 1;
        grp.speed = speed;
        continue;
      }
      let tx = sx;
      let ty = sy;
      const team = this.team[grp.members[0]!]!;
      if (!this.clearLine(team, grp.ax, grp.ay, sx, sy, grp.cls)) {
        const field = this.fieldFor(team, this.map.cellAt(sx, sy), grp.cls);
        if (!field) continue; // wait a moment for the route
        const size = this.map.width;
        let cell = this.map.cellAt(grp.ax, grp.ay);
        // Straight to the farthest of the next tiles it can see, so the way doesn't zigzag from tile to tile.
        for (let k = 0; k < 8; k++) {
          const dir = field.dir[cell]!;
          if (dir === DIR_GOAL || dir === DIR_NONE) break;
          cell += DIR_X[dir]! + DIR_Y[dir]! * size;
          const [nx, ny] = this.centreOf(cell);
          if (k > 0 && !this.clearLine(team, grp.ax, grp.ay, nx, ny, grp.cls)) break;
          tx = nx;
          ty = ny;
        }
      }
      const dx = tx - grp.ax;
      const dy = ty - grp.ay;
      const len = F.distance(0, 0, dx, dy);
      if (len > 0) {
        const step = Math.min(speed, len);
        const fromX = grp.ax;
        const fromY = grp.ay;
        // The leader point keeps a tank's width from rock, so places beside it fit tanks.
        [grp.ax, grp.ay] = this.roomy(this.viewOf(team), grp.ax + Math.trunc((dx * step) / len), grp.ay + Math.trunc((dy * step) / len), grp.cls);
        // The way it really went (it slides along rock), averaged over the last updates.
        const gone = Math.max(1, F.distance(fromX, fromY, grp.ax, grp.ay));
        const hx = Math.trunc(((grp.ax - fromX) * F.ONE) / gone);
        const hy = Math.trunc(((grp.ay - fromY) * F.ONE) / gone);
        const fresh = grp.hx === 0 && grp.hy === 0;
        grp.hx = fresh ? hx : Math.trunc((grp.hx * 5 + hx) / 6);
        grp.hy = fresh ? hy : Math.trunc((grp.hy * 5 + hy) / 6);
      }
      grp.speed = speed;
    }
  }

  /** How far it is along the group's route from (x, y) to its next stop, in fifths of a tile; -1 if not known. */
  private routeLeft(grp: MoveGroup, x: Fixed, y: Fixed, cls: number): number {
    const goal = this.map.cellAt(grp.stops[grp.index * 2]!, grp.stops[grp.index * 2 + 1]!);
    const field = this.fieldFor(this.team[grp.members[0]!]!, goal, cls);
    if (!field) return -1;
    const size = this.map.width;
    let cell = this.map.cellAt(x, y);
    let left = 0;
    for (let k = 0; k < 2 * (size + this.map.height); k++) {
      const d = field.dir[cell]!;
      if (d === DIR_GOAL) return left;
      if (d === DIR_NONE) return -1;
      left += DIR_X[d] !== 0 && DIR_Y[d] !== 0 ? 7 : 5;
      cell += DIR_X[d]! + DIR_Y[d]! * size;
    }
    return -1;
  }

  /**
   * Whether unit u is out of formation and farther along the route than the
   * group, with rock between it and its place (tx, ty). It waits there for the
   * group: going on to the stop and back to its place by turns, it would shake.
   */
  private isAhead(u: number, grp: MoveGroup, tx: Fixed, ty: Fixed): boolean {
    if (this.clearLine(this.team[u]!, this.x[u]!, this.y[u]!, tx, ty, this.classOf(u))) return false;
    const lead = this.leadLeft[this.groupOf[u]!] ?? -1;
    const left = this.routeLeft(grp, this.x[u]!, this.y[u]!, this.classOf(u));
    return lead >= 0 && left >= 0 && left < lead;
  }

  /**
   * A unit's place in its group right now: beside the leader point, kept on the
   * map. A place inside rock is pulled in toward the leader point, half a tile at
   * a time, until it is on open ground: the formation squeezes past rock and
   * spreads out again after it, keeping each unit's lane. Notes in `pulledIn`
   * how far the place was moved: a squeezed crowd can't all stand at the leader
   * point, so on a ramp or between blocks its units follow in a longer column.
   */
  private placeOf(u: number, grp: MoveGroup): [Fixed, Fixed] {
    const map = this.viewOf(this.team[u]!);
    const { from, spot } = this.places;
    // While the leader point waits and the map stays as it is, the place does too.
    const o = u * PLACE_FROM;
    const [ox, oy, kind] = [this.offX[u]!, this.offY[u]!, this.team[u]! * 8 + this.classOf(u)];
    if (from[o] === grp.ax && from[o + 1] === grp.ay && from[o + 2] === ox && from[o + 3] === oy && from[o + 4] === map.version && from[o + 5] === kind) {
      this.pulledIn = spot[u * 3 + 2]!;
      return [spot[u * 3]!, spot[u * 3 + 1]!];
    }
    const at = this.findPlace(u, grp, map);
    from[o] = grp.ax;
    from[o + 1] = grp.ay;
    from[o + 2] = ox;
    from[o + 3] = oy;
    from[o + 4] = map.version;
    from[o + 5] = kind;
    spot[u * 3] = at[0];
    spot[u * 3 + 1] = at[1];
    spot[u * 3 + 2] = this.pulledIn;
    return at;
  }
  /** The last answers of placeOf by unit, and what they were worked out from. Nothing to save: they are only found again. */
  private readonly places: { from: Int32Array; spot: Int32Array };

  private findPlace(u: number, grp: MoveGroup, map: TileMap): [Fixed, Fixed] {
    const ox = this.offX[u]!;
    const oy = this.offY[u]!;
    const len = Math.abs(ox) + Math.abs(oy);
    const steps = Math.max(1, Math.ceil(len / F.HALF));
    const cls = this.classOf(u);
    const region = map.region[cls]!;
    const area = region[this.map.cellAt(grp.ax, grp.ay)]!;
    // Never over a cliff or beyond rock: out from the leader point, stop at the first of either.
    const { rock, width } = map;
    let out = cls === AIR ? steps : 0;
    while (out < steps) {
      const x = this.clampX(grp.ax + Math.trunc((ox * (out + 1)) / steps));
      const y = this.clampY(grp.ay + Math.trunc((oy * (out + 1)) / steps));
      if (rock[(y >> F.FRACTION_BITS) * width + (x >> F.FRACTION_BITS)]) break;
      out++;
    }
    for (let k = out; k > 0; k--) {
      const x = this.clampX(grp.ax + Math.trunc((ox * k) / steps));
      const y = this.clampY(grp.ay + Math.trunc((oy * k) / steps));
      if (region[this.map.cellAt(x, y)] === area) {
        this.pulledIn = Math.trunc((len * (steps - k)) / steps);
        return this.roomy(map, x, y, cls);
      }
    }
    this.pulledIn = len;
    return [grp.ax, grp.ay];
  }

  /** The spot moved away from rock faces so a unit of size class `cls` fits there (unchanged if that leaves its area). */
  private roomy(map: TileMap, x: Fixed, y: Fixed, cls: number): [Fixed, Fixed] {
    if (cls === AIR) return [this.clampX(x), this.clampY(y)];
    this.resolveRocks(x, y, (cls !== SMALL ? this.config.tank.radius : this.config.orders.soldierRadius) + (F.ONE >> 3), map, cls === HAUL);
    const region = map.region[cls]!;
    return region[this.map.cellAt(this.outX, this.outY)] === region[this.map.cellAt(x, y)] ? [this.outX, this.outY] : [x, y];
  }

  /** Drives a group member toward its place; returns its speed. */
  private steerMember(i: number, grp: MoveGroup): number {
    const orders = this.config.orders;
    const x = this.x[i]!;
    const y = this.y[i]!;
    const [tx, ty] = this.placeOf(i, grp);
    this.destX[i] = tx;
    this.destY[i] = ty;
    const d = F.distance(x, y, tx, ty);
    if (grp.done) {
      if (d <= orders.arriveRadius) {
        this.finishMove(i);
        return 0;
      }
      // Inside the slack, a unit that stops getting closer has arrived as near as the crowd allows.
      if (d <= this.slack[i]!) {
        this.stuck[i] = d >= this.lastDist[i]! - 8 ? this.stuck[i]! + 1 : 0;
        if (this.stuck[i]! > orders.stuckTicks) {
          this.finishMove(i);
          return 0;
        }
      } else {
        this.stuck[i] = 0;
      }
      this.lastDist[i] = d;
    } else if (grp.speed === 0 && (d <= orders.arriveRadius || (d <= orders.groupLagDistance && (this.standing[i] || this.pushX[i] !== 0 || this.pushY[i] !== 0)))) {
      this.blocked[i] = 0;
      return 0; // in its place while the group waits, or as near as the crowd lets it
    }
    // How far ahead of its place the unit is, along the way the group is heading (negative: behind).
    const early = -(((tx - x) * grp.hx + (ty - y) * grp.hy) >> F.FRACTION_BITS);
    const moving = grp.speed > 0 || early < -orders.arriveRadius;
    if (!grp.done && moving && d <= 2 * orders.groupLagDistance && (grp.hx !== 0 || grp.hy !== 0)) {
      // In formation: aim ahead of its place, the way the group is heading, and slow down when
      // early. Aiming at the place itself, a fast unit passes it, turns back, and shakes.
      const cls = this.classOf(i);
      for (let far = 2; far > 0; far--) {
        const px = this.clampX(tx + far * grp.hx);
        const py = this.clampY(ty + far * grp.hy);
        if (this.viewOf(this.team[i]!).region[cls]![this.map.cellAt(px, py)] !== this.areaOf(i) || (d > orders.arriveRadius && !this.clearLine(this.team[i]!, x, y, px, py, cls))) continue;
        const full = this.driveToward(i, px, py, -1, true, false, true);
        const pace = Math.max(0, grp.speed - (early >> 2));
        if (pace < full >> 1) this.blocked[i] = 0; // slow on purpose, not stuck
        return Math.min(full, pace);
      }
    }
    if (!grp.done && d > orders.arriveRadius && this.isAhead(i, grp, tx, ty)) {
      this.blocked[i] = 0;
      return 0;
    }
    // Straight to its place when no rock is in the way; otherwise along the group's
    // route, or, once the group has stopped, along a route to its own place.
    const routeCell = grp.done
      ? this.map.cellAt(tx, ty)
      : this.map.cellAt(grp.stops[grp.index * 2]!, grp.stops[grp.index * 2 + 1]!);
    const speed = this.driveToward(i, tx, ty, routeCell, true, false, !grp.done && d <= orders.groupLagDistance);
    // Keep pace with the leader point instead of overshooting the place.
    return Math.min(speed, Math.max(grp.speed, d >> 2));
  }

  /** A group member has reached its place at the last stop. */
  private finishMove(i: number): void {
    const x = this.destX[i]!;
    const y = this.destY[i]!;
    const guard = this.thenGuard[i]!;
    this.resetOrder(i);
    if (guard) {
      this.order[i] = ORDER_GUARD;
      this.anchorX[i] = x;
      this.anchorY[i] = y;
    }
  }

  /** Starts driving to (px, py), routing by the group's shared spot (gx, gy). */
  private startLeg(i: number, px: Fixed, py: Fixed, gx: Fixed, gy: Fixed, mode: number): void {
    this.order[i] = mode === MOVE_ATTACK ? ORDER_ATTACK_MOVE : mode === MOVE_FORCE ? ORDER_FORCE_MOVE : ORDER_MOVE;
    this.destX[i] = px;
    this.destY[i] = py;
    this.goal[i] = this.map.cellAt(gx, gy);
    this.stuck[i] = 0;
    this.lastDist[i] = 0;
    if (mode === MOVE_FORCE) this.target[i] = -1;
  }

  /** A unit on a single leg of its own (such as Scatter) has arrived. */
  private onArrive(i: number): void {
    if (this.thenGuard[i]) {
      const gx = this.destX[i]!;
      const gy = this.destY[i]!;
      this.resetOrder(i);
      this.order[i] = ORDER_GUARD;
      this.anchorX[i] = gx;
      this.anchorY[i] = gy;
      return;
    }
    this.resetOrder(i);
  }

  /** Keeps a position on the map, a tank's radius from the edge. */
  clampX(v: number): Fixed {
    return this.clampTo(v, this.map.width);
  }

  clampY(v: number): Fixed {
    return this.clampTo(v, this.map.height);
  }

  private clampTo(v: number, tiles: number): Fixed {
    const r = this.config.tank.radius;
    const limit = F.fromInt(tiles) - r;
    const w = Math.trunc(v);
    return w < r ? r : w > limit ? limit : w;
  }

  /** The spot itself if it is on reachable ground, else the centre of the nearest reachable tile. */
  snapToReachable(x: Fixed, y: Fixed): [Fixed, Fixed] | null {
    if (this.map.reachable[this.map.cellAt(x, y)]) return [x, y];
    const size = this.map.width;
    const tx = x >> F.FRACTION_BITS;
    const ty = y >> F.FRACTION_BITS;
    for (let r = 1; r <= 16; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy) !== r) continue;
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= this.map.height) continue;
          if (this.map.reachable[ny * size + nx]) return [F.fromInt(nx) + F.HALF, F.fromInt(ny) + F.HALF];
        }
      }
    }
    return null;
  }

  private fieldFor(team: number, cell: number, cls: number): FlowField | undefined {
    const k = this.fogOn ? this.sideOf[team]! : 0;
    const routes = this.routes[k]!;
    const parked = this.parked[k]!;
    let field = routes.get(cell, this.tick, cls);
    if (!field && this.buildBudget > 0) {
      this.buildBudget--;
      field = routes.build(cell, this.tick, cls, parked);
    } else if (
      field &&
      this.buildBudget > 1 &&
      field.parked !== parked &&
      this.tick - field.builtAt >= this.config.orders.rerouteTicks
    ) {
      // Units have parked elsewhere since: look for a better way.
      this.buildBudget--;
      field = routes.rebuild(cell, this.tick, cls, parked);
    }
    return field;
  }

  /** Nearest enemy within `radius` of unit i, or -1 (nearest first, lowest ID on a tie). */
  private nearestEnemy(i: number, radius: number): number {
    const r2 = radius * radius;
    const reach = Math.ceil(radius / (this.grid.bucketTiles * F.ONE));
    const { start, items, side } = this.grid;
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const bx = this.grid.bucketCoord(xi);
    const by = this.grid.bucketCoord(yi);
    let best = r2 + 1;
    let found = -1;
    for (let gy = Math.max(0, by - reach); gy <= Math.min(side - 1, by + reach); gy++) {
      for (let gx = Math.max(0, bx - reach); gx <= Math.min(side - 1, bx + reach); gx++) {
        const b = gy * side + gx;
        for (let k = start[b]!; k < start[b + 1]!; k++) {
          const j = items[k]!;
          if (this.team[j] === this.team[i]) continue;
          const dx = this.x[j]! - xi;
          const dy = this.y[j]! - yi;
          const d2 = dx * dx + dy * dy;
          if (d2 < best || (d2 === best && j < found)) {
            best = d2;
            found = j;
          }
        }
      }
    }
    return found;
  }

  private combatPlayer(i: number): void {
    const tank = this.config.tank;
    const range2 = tank.range * tank.range;
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const o = this.order[i]!;
    let tgt = this.target[i]!;
    let ground = false;

    if (o === ORDER_FORCE_MOVE) {
      tgt = -1;
    } else if (o === ORDER_ATTACK) {
      const t = this.orderTarget[i]!;
      if (t < 0 || !this.alive[t]) {
        this.resetOrder(i);
        tgt = -1;
      } else {
        tgt = t;
      }
    } else if (o === ORDER_FORCE_FIRE) {
      tgt = -1;
      ground = true;
    } else {
      // Fire at what comes near. Guards look further, but only around the spot they guard.
      const guard = o === ORDER_GUARD;
      const radius = guard ? this.config.orders.guardRadius : tank.range;
      if (guard && this.anchorUnit[i]! >= 0 && this.alive[this.anchorUnit[i]!]) {
        this.anchorX[i] = this.x[this.anchorUnit[i]!]!;
        this.anchorY[i] = this.y[this.anchorUnit[i]!]!;
      }
      if (tgt >= 0) {
        const cx = guard ? this.anchorX[i]! : xi;
        const cy = guard ? this.anchorY[i]! : yi;
        const dx = this.x[tgt]! - cx;
        const dy = this.y[tgt]! - cy;
        if (!this.alive[tgt] || dx * dx + dy * dy > radius * radius) tgt = -1;
      }
      if (tgt < 0 && (i + this.tick) % tank.targetScanTicks === 0) tgt = this.nearestEnemy(i, radius);
    }
    this.target[i] = tgt;

    let ax = this.hull[i]!;
    let inRange = false;
    if (ground) {
      ax = A.atan2(this.fireY[i]! - yi, this.fireX[i]! - xi);
      const dx = this.fireX[i]! - xi;
      const dy = this.fireY[i]! - yi;
      inRange = dx * dx + dy * dy <= range2;
    } else if (tgt >= 0) {
      ax = A.atan2(this.y[tgt]! - yi, this.x[tgt]! - xi);
      const dx = this.x[tgt]! - xi;
      const dy = this.y[tgt]! - yi;
      inRange = dx * dx + dy * dy <= range2;
    }
    this.turret[i] = A.turnToward(this.turret[i]!, ax, tank.turretTurnRate);
    if (this.reload[i]! > 0) this.reload[i]!--;
    if (inRange && this.reload[i] === 0) {
      const off = A.diff(this.turret[i]!, ax);
      if (off <= tank.aimTolerance && off >= -tank.aimTolerance) {
        if (ground) this.fireAt(i, this.fireX[i]!, this.fireY[i]!, -1);
        else this.fire(i, tgt);
      }
    }
  }

  /** Fires a shell at a spot; target -1 hits everything near the spot. */
  private fireAt(i: number, ex: Fixed, ey: Fixed, tgt: number): void {
    const tank = this.config.tank;
    if (this.shellCount >= this.shellImpact.length) return;
    const t = this.turret[i]!;
    const sx = this.x[i]! + ((A.cos(t) * tank.barrelLength) >> 10);
    const sy = this.y[i]! + ((A.sin(t) * tank.barrelLength) >> 10);
    const dist = F.distance(sx, sy, ex, ey);
    const flight = Math.max(1, Math.floor((dist + tank.shellSpeed - 1) / tank.shellSpeed));
    const s = this.shellCount++;
    this.shellImpact[s] = this.tick + flight;
    this.shellX[s] = ex;
    this.shellY[s] = ey;
    this.shellTarget[s] = tgt;
    this.reload[i] = tank.reloadTicks + this.rng.nextInt(tank.reloadJitterTicks + 1);
    this.emit(EV_FIRED, i, sx, sy, ex, ey, flight);
  }

  /** Decides where a player unit drives this update; returns its speed. */
  private steerPlayer(i: number): number {
    const tank = this.config.tank;
    const orders = this.config.orders;
    const o = this.order[i]!;
    const x = this.x[i]!;
    const y = this.y[i]!;
    const near = (this.rangeOf(i) * 7) >> 3; // close enough to fire with a margin
    if (this.dug[i] || this.off[i]! > this.tick) return 0;
    switch (o) {
      case ORDER_ENTER:
        return this.base ? this.base.steerEnter(i) : 0;
      case ORDER_MEND:
        return this.base ? this.base.steerMend(i) : 0;
      case ORDER_MOVE:
      case ORDER_ATTACK_MOVE:
      case ORDER_FORCE_MOVE: {
        if (o === ORDER_ATTACK_MOVE && this.target[i]! >= 0) return this.closeIn(i, this.target[i]!, near); // fight
        const grp = this.groupOf[i]! >= 0 ? this.moveGroups[this.groupOf[i]!] : null;
        if (grp) return this.steerMember(i, grp);
        const d = F.distance(x, y, this.destX[i]!, this.destY[i]!);
        if (d <= orders.arriveRadius) {
          this.onArrive(i);
          return 0;
        }
        // Inside the stuck radius, a unit that stops getting closer has arrived
        // as near as the crowd allows.
        if (d <= this.slack[i]!) {
          this.stuck[i] = d >= this.lastDist[i]! - 8 ? this.stuck[i]! + 1 : 0;
          if (this.stuck[i]! > orders.stuckTicks) {
            this.onArrive(i);
            return 0;
          }
        } else {
          this.stuck[i] = 0;
        }
        this.lastDist[i] = d;
        return this.driveToward(i, this.destX[i]!, this.destY[i]!, this.goal[i]!);
      }
      case ORDER_GUARD: {
        const tgt = this.target[i]!;
        if (tgt >= this.count) return 0; // firing at a building in range
        if (tgt >= 0) return this.closeIn(i, tgt, near);
        const back = this.anchorUnit[i]! >= 0 ? orders.guardReturnRadius * 2 : orders.guardReturnRadius;
        if (F.distance(x, y, this.anchorX[i]!, this.anchorY[i]!) <= back) return 0;
        return this.driveToward(i, this.anchorX[i]!, this.anchorY[i]!, this.map.cellAt(this.anchorX[i]!, this.anchorY[i]!), true);
      }
      case ORDER_ATTACK: {
        const t = this.orderTarget[i]!;
        if (t < 0 || (t < this.count && !this.alive[t])) return 0;
        return this.closeIn(i, t, near);
      }
      case ORDER_HARVEST:
        return this.base ? this.base.steerHarvester(i) : 0;
      case ORDER_FORCE_FIRE: {
        if (this.base && UNITS[this.utype[i]!]!.weapon < 0) {
          // Matches saved before 0.31.1 can hold this order for a unit without a weapon.
          this.resetOrder(i);
          return 0;
        }
        const [fx, fy] = this.fireSpot(i);
        if (UNITS[this.utype[i]!]!.passes) return this.flyOver(i, fx, fy);
        if (F.distance(x, y, fx, fy) <= this.nearFor(i, near, fx, fy) && this.canReach(i, fx, fy)) return 0;
        return this.driveToward(i, fx, fy, this.map.cellAt(fx, fy));
      }
      default:
        return 0;
    }
  }

  /** `near`, but from high ground to a spot on low ground its whole reach: closer by would mean leaving the plateau. */
  private nearFor(i: number, near: number, x: Fixed, y: Fixed): number {
    return this.base && this.highAt(this.x[i]!, this.y[i]!) && !this.highAt(x, y) ? this.rangeOf(i) + COMBAT.highGroundRange : near;
  }

  /** Drives unit i to within `near` of target t, going round friends who already stand and fire. */
  private closeIn(i: number, t: number, near: number): number {
    const x = this.x[i]!;
    const y = this.y[i]!;
    if (UNITS[this.utype[i]!]!.passes) return this.flyOver(i, ...this.targetSpot(t));
    if (UNITS[this.utype[i]!]!.ability === 'leap' && this.leapAt(i, ...this.aimPoint(i, t))) return 0;
    if (this.press[i]! > 0) {
      // Friends behind want to fire too: step closer.
      this.press[i]!--;
      near = Math.trunc((near * COMBAT.pressPercent) / 100);
    }
    const [ax, ay] = this.base ? this.aimPoint(i, t) : [this.x[t]!, this.y[t]!];
    if (F.distance(x, y, ax, ay) <= this.nearFor(i, near, ax, ay) && this.sightOn(i, t, ax, ay)) {
      this.flank[i] = 0;
      return 0;
    }
    if (t >= this.count) {
      const [bx, by, cell] = this.base!.besideCell(t - this.count, x, y, this.classOf(i), this.areaOf(i), this.team[i]!);
      return this.driveToward(i, bx, by, cell, true, true);
    }
    return this.driveToward(i, this.x[t]!, this.y[t]!, this.map.cellAt(this.x[t]!, this.y[t]!), true, true);
  }

  /** Whether nothing but distance keeps unit i from hitting target t at (ax, ay). */
  private sightOn(i: number, t: number, ax: Fixed, ay: Fixed): boolean {
    const w = UNITS[this.utype[i]!]!.weapon;
    return (w >= 0 && WEAPONS[w]!.over === 1) || (this.base !== null && t < this.count && this.flies(t)) || this.clearShot(this.x[i]!, this.y[i]!, ax, ay);
  }

  /** A Crop Duster flies over (x, y), a little further, and back over it, leaving gas as long as it is near. */
  private flyOver(i: number, x: Fixed, y: Fixed): number {
    const { onTicks, reach, everyTicks, radius, gasTicks } = COMBAT.duster;
    const d = F.distance(this.x[i]!, this.y[i]!, x, y);
    if (d <= reach && (this.tick + i) % everyTicks === 0) this.layGas(this.team[i]!, this.x[i]!, this.y[i]!, radius, gasTicks);
    if (this.pass[i]! > 0) {
      this.pass[i]!--;
      return this.speedOf(i);
    }
    if (d <= F.HALF) this.pass[i] = onTicks;
    return this.driveToward(i, x, y, -1);
  }

  /** Turns `want` along a firing line when a friend stands and fires right ahead of unit i. */
  private goRound(i: number, want: number): number {
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const { start, items, side } = this.grid;
    // Some units have moved since they were sorted into buckets: a tile more than the friends can be away.
    const near = this.radius[i]! + WIDEST + F.HALF;
    const gx0 = this.grid.bucketCoord(xi - near - F.ONE);
    const gx1 = this.grid.bucketCoord(xi + near + F.ONE);
    const gy1 = this.grid.bucketCoord(yi + near + F.ONE);
    let turn = 0;
    let bestD = 0;
    let ahead = -1;
    for (let gy = this.grid.bucketCoord(yi - near - F.ONE); gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const b = gy * side + gx;
        for (let k = start[b]!; k < start[b + 1]!; k++) {
          const j = items[k]!;
          if (j === i || !this.alive[j] || !this.standing[j] || this.flies(j) || this.foes(this.team[j]!, this.team[i]!)) continue;
          const dx = this.x[j]! - xi;
          const dy = this.y[j]! - yi;
          if (dx > near || dx < -near || dy > near || dy < -near) continue;
          const d = F.distance(0, 0, dx, dy);
          if (d > this.radius[i]! + this.radius[j]! + F.HALF || (turn !== 0 && d >= bestD)) continue;
          const off = A.diff(want, A.atan2(dy, dx));
          if (off > 640 || off < -640) continue;
          // The friend is to the right of the way: go left, and the other way round.
          turn = off > 0 || (off === 0 && i & 1) ? 2 : 1;
          bestD = d;
          ahead = j;
        }
      }
    }
    if (ahead >= 0) this.press[ahead] = PRESS_TICKS;
    if (turn === 0) {
      if ((this.tick + i) % 16 === 0) this.flank[i] = 0;
      return this.flank[i] === 0 ? want : A.wrap(this.flank[i] === 1 ? want + 340 : want - 340);
    }
    // Keep going round the same way once started.
    if (this.flank[i] === 0) this.flank[i] = turn;
    return A.wrap(this.flank[i] === 1 ? want + 683 : want - 683);
  }

  /**
   * Turns the hull toward (px, py) and returns the speed. Far away, the route
   * follows the flow field for `goalCell` (-1 for none); close by it drives
   * straight. When the goal can't be reached (walled in, or built over), the
   * unit goes to the nearest spot it can reach. With `flanking`, it goes round
   * friends in a firing line. `gentle` turns the hull softly toward small changes of course.
   */
  driveToward(i: number, px: Fixed, py: Fixed, goalCell: number, straightWhenClear = false, flanking = false, gentle = false): number {
    const tank = this.config.tank;
    const size = this.map.width;
    const x = this.x[i]!;
    const y = this.y[i]!;
    const cls = this.classOf(i);
    const team = this.team[i]!;
    // Aircraft need no route, and there is none for them.
    if (cls === AIR) goalCell = -1;
    const map = this.viewOf(team);
    const jammed = this.jam[i]! >= 2;
    let tx = px;
    let ty = py;
    // Straight at the spot only when it is near and nothing is in the way.
    const far = F.distance(x, y, px, py) > this.config.orders.directSteerDistance;
    let clear = goalCell >= 0 ? this.clearLine(team, x, y, px, py, cls, jammed) : true;
    if (goalCell >= 0 && (!clear || (far && !straightWhenClear))) {
      const region = map.region[cls]!;
      const area = this.areaOf(i);
      let goal = goalCell;
      if (region[goal] !== area) {
        goal = map.nearestIn(cls, area, px, py);
        if (goal < 0) return 0;
        [px, py] = this.centreOf(goal);
        clear = this.clearLine(team, x, y, px, py, cls, jammed);
        if (F.distance(x, y, px, py) <= F.ONE) return 0; // as near as it can get
        tx = px;
        ty = py;
      }
      const cell = this.map.cellAt(x, y);
      if (region[cell] !== area) {
        // Squeezed out of its area: back to the nearest ground that fits.
        [tx, ty] = this.centreOf(map.nearestIn(cls, area, x, y));
      } else {
        let field = this.fieldFor(team, goal, cls);
        if (!field) return 0; // wait a moment for the route
        let d = field.dir[cell]!;
        // At the group's spot but with rock between it and its own slot: route to the slot.
        const slotCell = this.map.cellAt(px, py);
        // At the group's spot, the group's route has done its job: from here on, drive
        // straight to the unit's own slot, or route to it if rock is in the way.
        // (Switching back would make the unit circle the group's spot.)
        // (Not for group members: their place moves with the group and has its own rule.)
        if (d === DIR_GOAL && slotCell !== goal && !straightWhenClear && region[slotCell] === area) {
          const own = this.goal[i] === goalCell;
          if (clear) {
            if (own) this.goal[i] = -1;
          } else {
            field = this.fieldFor(team, slotCell, cls);
            if (!field) return 0;
            d = field.dir[cell]!;
            if (own) this.goal[i] = slotCell;
          }
        }
        if (d !== DIR_GOAL && d !== DIR_NONE) {
          const cx = cell % size;
          const cy = (cell - cx) / size;
          tx = (cx + DIR_X[d]!) * F.ONE + F.HALF;
          ty = (cy + DIR_Y[d]!) * F.ONE + F.HALF;
        }
      }
    }
    // Traffic rule: a unit that has hardly moved for a while sidesteps to its right
    // for a moment. Two units meeting head-on both go right and pass each other.
    const orders = this.config.orders;
    const moved = Math.abs(x - this.seenX[i]!) + Math.abs(y - this.seenY[i]!);
    this.seenX[i] = x;
    this.seenY[i] = y;
    if (this.dodge[i]! > 0) {
      this.dodge[i]!--;
    } else if (moved < this.speedOf(i) >> 2) {
      this.blocked[i]!++;
      if (this.blocked[i]! > orders.blockedTicks) {
        this.blocked[i] = 0;
        this.dodge[i] = orders.dodgeTicks;
        if (this.jam[i]! < 6) this.jam[i]!++;
      }
    } else {
      this.blocked[i] = 0;
      if (this.jam[i]! > 0 && (this.tick + i) % 32 === 0) this.jam[i]!--;
    }
    let want = A.atan2(ty - y, tx - x);
    if (this.base && this.flies(i)) {
      // Nothing to go round up there.
      this.dodge[i] = 0;
      flanking = false;
    }
    // Map y points down the screen, so adding to the angle turns right. Still stuck
    // after a turn to the right, it tries the left.
    if (this.dodge[i]! > 0 && !flanking) want = A.wrap(want + (this.jam[i]! > 1 && this.jam[i]! % 2 === 0 ? -orders.dodgeAngle : orders.dodgeAngle));
    else if (flanking) want = this.goRound(i, want);
    // In a crowd the way round changes all the time: turn at half the rate, so the hull doesn't twitch.
    let rate = flanking && this.flank[i]! > 0 ? tank.hullTurnRate >> 1 : tank.hullTurnRate;
    if (gentle) rate = Math.min(rate, Math.max(8, Math.abs(A.diff(this.hull[i]!, want)) >> 2));
    this.hull[i] = A.turnToward(this.hull[i]!, want, rate);
    const off = A.diff(this.hull[i]!, want);
    const speed = this.speedOf(i);
    return off > 512 || off < -512 ? speed >> 2 : speed;
  }

  /**
   * True when a unit of size class `cls` can drive the straight line between two
   * spots without touching rock or a building side `team` knows of (checked every half tile). With `around`, tiles
   * where units stand still count as blocked too, except close to either end.
   */
  private clearLine(team: number, x0: Fixed, y0: Fixed, x1: Fixed, y1: Fixed, cls: number, around = false): boolean {
    if (cls === AIR) return true;
    const r = cls !== SMALL ? this.config.orders.wideClearance : this.config.orders.soldierClearance;
    const r2 = r * r;
    const { width: size, height, blocked, ground, fence, near } = this.viewOf(team);
    const kind = cls === HAUL && ground.hasRough ? ground.kind : null;
    const parkedMap = this.parkedMap[this.fogOn ? this.sideOf[team]! : 0]!;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.ceil((Math.abs(dx) + Math.abs(dy)) / F.HALF);
    for (let k = 1; k <= steps; k++) {
      const sx = x0 + Math.trunc((dx * k) / steps);
      const sy = y0 + Math.trunc((dy * k) / steps);
      if (around && k > 2 && k < steps - 4 && parkedMap[this.map.cellAt(sx, sy)]) return false;
      if (!near[this.map.cellAt(sx, sy)]) continue; // open ground all round
      const tx0 = Math.max(0, (sx - r) >> F.FRACTION_BITS);
      const tx1 = Math.min(size - 1, (sx + r) >> F.FRACTION_BITS);
      const ty0 = Math.max(0, (sy - r) >> F.FRACTION_BITS);
      const ty1 = Math.min(height - 1, (sy + r) >> F.FRACTION_BITS);
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          if (!blocked[ty * size + tx] && !(kind && kind[ty * size + tx] === ROUGH) && !(cls === SMALL && fence[ty * size + tx])) continue;
          const left = tx << F.FRACTION_BITS;
          const top = ty << F.FRACTION_BITS;
          const ox = sx < left ? left - sx : sx > left + F.ONE ? sx - left - F.ONE : 0;
          const oy = sy < top ? top - sy : sy > top + F.ONE ? sy - top - F.ONE : 0;
          if (ox * ox + oy * oy < r2) return false;
        }
      }
    }
    return true;
  }

  // ---- output -----------------------------------------------------------

  emit(type: number, a: number, b: number, c: number, d: number, e: number, f: number): void {
    const at = this.eventCount * EVENT_STRIDE;
    if (at + EVENT_STRIDE > this.events.length) {
      const bigger = new Int32Array(this.events.length * 2);
      bigger.set(this.events);
      this.events = bigger;
    }
    const ev = this.events;
    ev[at] = type;
    ev[at + 1] = a;
    ev[at + 2] = b;
    ev[at + 3] = c;
    ev[at + 4] = d;
    ev[at + 5] = e;
    ev[at + 6] = f;
    this.eventCount++;
  }

  /** Writes every unit's state, UNIT_STRIDE whole numbers each. For side `viewer`, enemies it can't see are left out. */
  writeUnits(out: Int32Array, viewer = -1): void {
    const aboard = new Map<number, number>();
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i] || this.inside[i]! < ABOARD || this.inside[i] === BURIED) continue;
      const c = this.inside[i]! - ABOARD;
      aboard.set(c, (aboard.get(c) ?? 0) + (isVehicle(this.utype[i]!) ? 1 << (STATE_VEHICLES_SHIFT - STATE_LOAD_SHIFT) : 1));
    }
    for (let i = 0; i < this.count; i++) {
      const o = i * UNIT_STRIDE;
      if (viewer >= 0 && this.alive[i] && this.team[i] !== viewer && (this.inside[i]! >= 0 || !this.sees(viewer, this.x[i]!, this.y[i]!))) {
        out.fill(0, o, o + UNIT_STRIDE);
        out[o + U_AIMS_AT] = -1;
        continue;
      }
      out[o + U_X] = this.x[i]!;
      out[o + U_Y] = this.y[i]!;
      out[o + U_HULL] = this.hull[i]!;
      out[o + U_TURRET] = this.turret[i]!;
      out[o + U_FLAGS] =
        (this.alive[i] ? FLAG_ALIVE : 0) | (this.team[i] ? FLAG_TEAM : 0) | (this.team[i]! << FLAG_OWNER_SHIFT) | (this.utype[i]! << FLAG_TYPE_SHIFT);
      out[o + U_HP] = this.hp[i]!;
      out[o + U_ORDER] = this.order[i]!;
      const attacks = this.order[i] === ORDER_ATTACK || this.order[i] === ORDER_FORCE_FIRE || this.order[i] === ORDER_ENTER || this.order[i] === ORDER_MEND;
      out[o + U_AIMS_AT] = this.alive[i] && attacks ? this.orderTarget[i]! : -1;
      out[o + U_STATE] =
        this.rank[i]! |
        (this.dug[i] ? STATE_DUG : 0) |
        (this.drive[i]! > 0 ? STATE_OVERDRIVE : 0) |
        (this.inside[i]! >= 0 ? STATE_INSIDE : 0) |
        (this.base && this.alive[i] && this.hp[i]! < this.maxHp(i) && this.maintained(i) ? STATE_MENDING : 0) |
        (this.corroded[i]! > this.tick ? STATE_CORRODED : 0) |
        (this.off[i]! > this.tick ? STATE_OFF : 0) |
        (this.upgraded(i, UPGRADE_ARMOR) ? STATE_PLATED : 0) |
        (this.slowed[i]! > this.tick ? STATE_SLOWED : 0) |
        (this.inside[i] === BURIED ? STATE_BURIED : 0) |
        (this.perk[i] ? STATE_PERK : 0) |
        (viewer < 0 || this.team[i] === viewer ? (aboard.get(i) ?? 0) << STATE_LOAD_SHIFT : 0);
      out[o + U_COOL] = this.cool[i]!;
    }
  }

  /** The last update's events that side `viewer` may know of: its own, and what it sees. */
  eventsFor(viewer: number): Int32Array {
    const all = this.events;
    const end = this.eventCount * EVENT_STRIDE;
    if (!this.fogOn) return all.slice(0, end);
    const out: number[] = [];
    for (let e = 0; e < end; e += EVENT_STRIDE) {
      const a = all[e + 1]!;
      let ok = true;
      switch (all[e]) {
        case EV_FIRED: {
          const own = a >= 0 ? this.team[a] === viewer : this.base!.buildings[-1 - a]!.owner === viewer;
          ok = own || this.sees(viewer, all[e + 2]!, all[e + 3]!) || this.sees(viewer, all[e + 4]!, all[e + 5]!);
          break;
        }
        case EV_ARC:
          ok = this.sees(viewer, a, all[e + 2]!) || this.sees(viewer, all[e + 3]!, all[e + 4]!);
          break;
        case EV_LEAP:
          ok = this.sees(viewer, all[e + 2]!, all[e + 3]!) || this.sees(viewer, all[e + 4]!, all[e + 5]!);
          break;
        case EV_BURROW:
          ok = all[e + 5] === viewer || this.sees(viewer, all[e + 2]!, all[e + 3]!);
          break;
        case EV_CRATE_OPENED:
          ok = all[e + 4] === viewer || this.sees(viewer, all[e + 2]!, all[e + 3]!);
          break;
        case EV_CRATE:
        case EV_PULSE:
        case EV_PATCH:
        case EV_SALVAGED:
          ok = this.sees(viewer, all[e + 2]!, all[e + 3]!);
          break;
        case EV_DESTROYED:
          ok = all[e + 5] === viewer || this.sees(viewer, all[e + 2]!, all[e + 3]!);
          break;
        case EV_BUILDING_LOST:
          ok = all[e + 3] === viewer || this.base!.inSight(a, this.sideOf[viewer]!);
          break;
        case EV_OCCUPIED:
          ok = all[e + 3] === viewer || all[e + 4] === viewer || this.base!.inSight(a, this.sideOf[viewer]!);
          break;
        case EV_BUILT:
        case EV_UNIT_READY:
        case EV_SOLD:
        case EV_PROMOTED:
        case EV_RESEARCHED:
          ok = all[e + 3] === viewer;
          break;
        default:
          break;
      }
      if (ok) for (let k = 0; k < EVENT_STRIDE; k++) out.push(all[e + k]!);
    }
    return Int32Array.from(out);
  }

  get shellsInFlight(): number {
    return this.shellCount;
  }

  get fieldsBuilt(): number {
    return this.routes.reduce((n, r) => n + r.builds, 0);
  }

  /** FNV-1a hash of the whole rules state: equal checksums mean identical games. */
  checksum(): number {
    let h = 0x811c9dc5;
    const mix = (v: number): void => {
      h = Math.imul(h ^ (v & 0xff), 0x01000193);
      h = Math.imul(h ^ ((v >>> 8) & 0xff), 0x01000193);
      h = Math.imul(h ^ ((v >>> 16) & 0xff), 0x01000193);
      h = Math.imul(h ^ (v >>> 24), 0x01000193);
    };
    mix(this.tick);
    mix(this.rng.seed);
    mix(this.count);
    for (let i = 0; i < this.count; i++) {
      mix(this.x[i]!);
      mix(this.y[i]!);
      mix(this.hull[i]!);
      mix(this.turret[i]!);
      mix(this.hp[i]!);
      mix(this.alive[i]!);
      mix(this.target[i]!);
      mix(this.reload[i]!);
      mix(this.respawn[i]!);
    }
    for (const s of this.squads) {
      mix(s.goal);
      mix(s.pendingGoal);
      mix(s.retargetAt);
    }
    mix(this.shellCount);
    for (let s = 0; s < this.shellCount; s++) {
      mix(this.shellImpact[s]!);
      mix(this.shellX[s]!);
      mix(this.shellY[s]!);
      mix(this.shellTarget[s]!);
    }
    if (this.mode !== 'stress') {
      for (let i = 0; i < this.count; i++) {
        mix(this.order[i]!);
        mix(this.destX[i]!);
        mix(this.destY[i]!);
        mix(this.goal[i]!);
        mix(this.anchorX[i]!);
        mix(this.anchorY[i]!);
        mix(this.anchorUnit[i]!);
        mix(this.orderTarget[i]!);
        mix(this.fireX[i]!);
        mix(this.fireY[i]!);
        mix(this.thenGuard[i]!);
        mix(this.stuck[i]!);
        mix(this.lastDist[i]!);
        mix(this.slack[i]!);
        mix(this.blocked[i]!);
        mix(this.dodge[i]!);
        mix(this.jam[i]!);
        mix(this.standing[i]!);
        mix(this.flank[i]!);
        mix(this.seenX[i]!);
        mix(this.seenY[i]!);
        mix(this.groupOf[i]!);
        mix(this.offX[i]!);
        mix(this.offY[i]!);
      }
      mix(this.moveGroups.length);
      for (const grp of this.moveGroups) {
        if (!grp) {
          mix(-1);
          continue;
        }
        mix(grp.members.length);
        for (const u of grp.members) mix(u);
        mix(grp.cls);
        for (const v of grp.want) mix(v);
        mix(grp.stops.length);
        for (const v of grp.stops) mix(v);
        mix(grp.index);
        mix(grp.loop);
        mix(grp.ax);
        mix(grp.ay);
        mix(grp.done);
        mix(grp.speed);
        mix(grp.waited);
        // Left out while 0, so saves from 0.9.0, which don't have them, still check out.
        if (grp.hx || grp.hy) {
          mix(grp.hx);
          mix(grp.hy);
        }
      }
    }
    if (this.base) {
      for (let i = 0; i < this.count; i++) {
        mix(this.utype[i]!);
        mix(this.radius[i]!);
        mix(this.hitBy[i]!);
        mix(this.worth[i]!);
        mix(this.rank[i]!);
        mix(this.dug[i]!);
        mix(this.drive[i]!);
        mix(this.cool[i]!);
        mix(this.fought[i]!);
        mix(this.inside[i]!);
        // Left out while there is none, so saves from before 0.13.0 still check out.
        if (this.corroded[i]! > this.tick) mix(this.corroded[i]!);
        if (this.off[i]! > this.tick) mix(this.off[i]!);
        if (this.slowed[i]! > this.tick) mix(this.slowed[i]!);
        if (this.perk[i]) mix(this.perk[i]!);
        if (this.leaping(i)) {
          mix(this.landX[i]!);
          mix(this.landY[i]!);
        }
        if (UNITS[this.utype[i]!]!.second >= 0) {
          mix(this.target2[i]!);
          mix(this.reload2[i]!);
        }
      }
      if (this.gasSum) mix(this.gasSum);
      for (let k = 0; k < this.wrecks.length; k += WRECK_STRIDE) {
        if (this.wrecks[k + 4] && this.wrecks[k + 3]! > this.tick) for (let v = 0; v < WRECK_STRIDE; v++) mix(this.wrecks[k + v]!);
      }
      for (let s = 0; s < this.shellCount; s++) {
        mix(this.shellWeapon[s]!);
        mix(this.shellTeam[s]!);
        mix(this.shellForce[s]!);
        mix(this.shellSource[s]!);
        mix(this.shellBoost[s]!);
        if (WEAPONS[this.shellWeapon[s]!]!.cone > 0) {
          mix(this.shellFromX[s]!);
          mix(this.shellFromY[s]!);
        }
      }
      mix(this.fogSum);
      this.base.mixInto(mix);
    }
    return h >>> 0;
  }
}
