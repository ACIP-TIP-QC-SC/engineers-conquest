import civilRaw from '../../data/factions/civil.json';
import mechanicalRaw from '../../data/factions/mechanical.json';
import economyRaw from '../../data/economy.json';
import combatRaw from '../../data/combat.json';
import map1Raw from '../../data/maps/map1.json';
import type { Rect } from './config';

/**
 * Factions, buildings, units, economy values and Map 1, from `data/`. Every
 * faction's buildings and units go into one list each, so a building or unit
 * type is a single whole number in the rules and in snapshots.
 */

export type BuildingRole =
  | 'hq'
  | 'power'
  | 'refinery'
  | 'quarry'
  | 'barracks'
  | 'factory'
  | 'radar'
  | 'defense'
  | 'lab'
  | 'repair'
  | 'wall';
/** 'tank' is any fighting unit; its look says how it is drawn. */
export type UnitRole = 'tank' | 'harvester';
export type UnitLook = 'tank' | 'mech' | 'infantry' | 'harvester';

/** Damage types and armor classes, in the order of data/combat.json. */
export const DMG_BALLISTIC = 0;
export const DMG_EXPLOSIVE = 1;
export const DMG_ELECTRIC = 2;
export const DMG_CHEMICAL = 3;
export const DMG_FLAK = 4;
export const ARMOR_INFANTRY = 0;
export const ARMOR_LIGHT = 1;
export const ARMOR_HEAVY = 2;
export const ARMOR_STRUCTURE = 3;
export const ARMOR_AIR = 4;

/** One weapon (index in WEAPONS). Distances in sub-tiles, times in rules updates. */
export interface Weapon {
  index: number;
  /** Damage type (DMG_ values). */
  type: number;
  damage: number;
  range: number;
  reload: number;
  /** Shot speed per update; 0 for a charge that is planted (see fuse). */
  speed: number;
  /** Radius where enemies near the hit also take splashPercent of the damage. */
  splash: number;
  /** 1 when it can hit ground targets, air targets. */
  ground: number;
  air: number;
  /** Damage against aircraft, in percent. */
  airPercent: number;
  /** 1 for charges that only go on buildings. */
  buildingsOnly: number;
  /** Updates from planting a charge to the blast (0 for shots). */
  fuse: number;
}

export interface BuildingType {
  /** Index in BUILDINGS. */
  index: number;
  id: string;
  name: string;
  faction: number;
  role: BuildingRole;
  w: number;
  h: number;
  cost: number;
  power: number;
  hp: number;
  tier: number;
  /** Building type indexes that must stand (finished) before this one can be placed. */
  requires: number[];
  /** Most of this building one player may have, or 0 for no limit. */
  max: number;
  /** Unit type indexes this building trains (barracks and factories). */
  trains: number[];
  /** Index in WEAPONS for a defense that fires, or -1. */
  weapon: number;
}

export interface UnitType {
  /** Index in UNITS. Unit type 0 is the Phase 1 test tank. */
  index: number;
  id: string;
  name: string;
  faction: number;
  role: UnitRole;
  cost: number;
  hp: number;
  /** Sub-tiles per rules update. */
  speed: number;
  /** Scrap a harvester carries. */
  load: number;
  look: UnitLook;
  /** Armor class (ARMOR_ values). */
  armor: number;
  /** Index in WEAPONS, or -1 for none. */
  weapon: number;
  /** Size for pushing apart, in sub-tiles. */
  radius: number;
  /** How fast the gun (or the soldier) turns to aim, steps per update. */
  turn: number;
  /** Ballistic damage taken, in percent (Exo Trooper 75). */
  ballisticTaken: number;
}

export interface Faction {
  index: number;
  id: string;
  name: string;
  colour: string;
  trim: string;
  buildRatePercent: number;
  /** How fast its buildings are repaired, in percent (100 is normal). */
  repairPercent: number;
  /** 1 when defenses may go up near any of the faction's buildings (Rapid Formwork). */
  formwork: number;
  hq: number;
  harvester: number;
}

export interface Economy {
  startScrap: number;
  unitCap: number;
  buildRadius: number;
  formworkRadius: number;
  buildCScrapPerTick: number;
  lowPowerPercent: number;
  loadPerTick: number;
  unloadPerTick: number;
  fieldRegrowPerSecond: number;
  harvesterResumeTicks: number;
  quarryIncomePerMinute: number;
  arriveSlack: number;
  workReach: number;
  testTankCost: number;
  /** The most of each unit type in one building's queue. */
  queueLength: number;
  repairBasis: number;
  /** How fast repairs go, in percent of the build rate; the total cost stays the same. */
  repairRatePercent: number;
  /** Repair buildings: reach from their middle (sub-tiles), HP share mended a second, and what a full repair costs (share of the price). */
  bayRadius: number;
  bayPercentPerSecond: number;
  bayCostPercent: number;
  wallMaxSegments: number;
}

export interface FieldDef {
  x: number;
  y: number;
  radius: number;
  amount: number;
}

export interface MapDef {
  name: string;
  tiles: number;
  starts: readonly [Rect, Rect];
  /** Top-left tile of each player's HQ. */
  hq: readonly [readonly [number, number], readonly [number, number]];
  blocks: readonly Rect[];
  forests: readonly Rect[];
  fields: readonly FieldDef[];
}

interface RawWeapon {
  type: string;
  damage: number;
  range: number;
  reload: number;
  speed: number;
  splash?: number;
  ground?: number;
  air?: number;
  airPercent?: number;
  buildingsOnly?: number;
  fuse?: number;
}

interface RawFaction {
  id: string;
  name: string;
  colour: string;
  trim: string;
  buildRatePercent: number;
  repairPercent: number;
  formwork: number;
  units: {
    id: string;
    name: string;
    role: string;
    cost: number;
    hp: number;
    speed: number;
    load?: number;
    look?: string;
    armor?: string;
    radius?: number;
    turn?: number;
    ballisticTaken?: number;
    weapon?: RawWeapon;
  }[];
  buildings: {
    id: string;
    name: string;
    role: string;
    size: number[];
    cost: number;
    power: number;
    hp: number;
    tier: number;
    requires: string[];
    max?: number;
    /** 1 for buildings added after 0.8.5: they go at the end of the list, so older saves keep their type numbers. */
    later?: number;
    trains?: string[];
    weapon?: RawWeapon;
  }[];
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

checkWhole(economyRaw, 'economy');
export const ECONOMY = economyRaw as unknown as Economy;

export interface Combat {
  damageTypes: string[];
  armorClasses: string[];
  damagePercent: number[][];
  splashPercent: number;
  hitRadius: number;
  aimTolerance: number;
  targetScanTicks: number;
  /** On an attack move, units go after enemies this near, even out of range. */
  engageRadius: number;
  /** An idle unit joins a fight a friend this near is in. */
  helpRadius: number;
  /** A unit in range steps up to this share (percent) of its usual firing distance when friends behind it want to fire. */
  pressPercent: number;
  /** How far such a unit goes to join it, from where it stood. */
  callRadius: number;
  /** On an attack move, how far a unit goes to join a fight its own group is in. */
  groupCallRadius: number;
  /** Units are called to a fight until this many friends are there for each enemy unit, and for a building. */
  callCrowd: number;
  callCrowdBuilding: number;
  playerUnitCap: number;
  opponent: { firstWaveTicks: number; waveTicks: number; waveBase: number; waveGrowth: number; gatherTiles: number };
  lab: { maxPerSide: number; startGapTiles: number; attackDelayTicks: number };
}
checkWhole(combatRaw, 'combat');
export const COMBAT = combatRaw as unknown as Combat;

export const WEAPONS: Weapon[] = [];

function addWeapon(raw: RawWeapon | undefined, path: string): number {
  if (!raw) return -1;
  const type = COMBAT.damageTypes.indexOf(raw.type);
  if (type < 0) throw new Error(`${path}: unknown damage type ${raw.type}`);
  WEAPONS.push({
    index: WEAPONS.length,
    type,
    damage: raw.damage,
    range: raw.range,
    reload: raw.reload,
    speed: raw.speed,
    splash: raw.splash ?? 0,
    ground: raw.ground ?? 1,
    air: raw.air ?? 0,
    airPercent: raw.airPercent ?? 100,
    buildingsOnly: raw.buildingsOnly ?? 0,
    fuse: raw.fuse ?? 0,
  });
  return WEAPONS.length - 1;
}

function armorOf(name: string | undefined, path: string): number {
  const a = COMBAT.armorClasses.indexOf(name ?? 'heavy');
  if (a < 0) throw new Error(`${path}: unknown armor ${name}`);
  return a;
}

export const FACTIONS: Faction[] = [];
export const BUILDINGS: BuildingType[] = [];
export const UNITS: UnitType[] = [
  {
    index: 0,
    id: 'testTank',
    name: 'Test tank',
    faction: -1,
    role: 'tank',
    cost: ECONOMY.testTankCost,
    hp: 100,
    speed: 220,
    load: 0,
    look: 'tank',
    armor: ARMOR_HEAVY,
    // The Phase 1 tank's own gun, used only by the stress test and tank battle.
    weapon: addWeapon({ type: 'explosive', damage: 20, range: 9216, reload: 30, speed: 1536 }, 'testTank'),
    radius: 820,
    turn: 128,
    ballisticTaken: 100,
  },
];

const RAW_FACTIONS = [civilRaw, mechanicalRaw] as unknown as RawFaction[];

function addBuildingType(raw: RawFaction, f: number, b: RawFaction['buildings'][number]): void {
  BUILDINGS.push({
    index: BUILDINGS.length,
    id: b.id,
    name: b.name,
    faction: f,
    role: b.role as BuildingRole,
    w: b.size[0]!,
    h: b.size[1]!,
    cost: b.cost,
    power: b.power,
    hp: b.hp,
    tier: b.tier,
    requires: [],
    max: b.max ?? 0,
    trains: [],
    weapon: addWeapon(b.weapon, `${raw.id}.${b.id}`),
  });
}

for (const raw of RAW_FACTIONS) {
  checkWhole(raw, raw.id);
  const f = FACTIONS.length;
  for (const b of raw.buildings) if (!b.later) addBuildingType(raw, f, b);
  let harvester = -1;
  for (const u of raw.units) {
    const index = UNITS.length;
    UNITS.push({
      index,
      id: u.id,
      name: u.name,
      faction: f,
      role: u.role as UnitRole,
      cost: u.cost,
      hp: u.hp,
      speed: u.speed,
      load: u.load ?? 0,
      look: (u.look ?? 'tank') as UnitLook,
      armor: armorOf(u.armor, `${raw.id}.${u.id}`),
      weapon: addWeapon(u.weapon, `${raw.id}.${u.id}`),
      radius: u.radius ?? 820,
      turn: u.turn ?? 128,
      ballisticTaken: u.ballisticTaken ?? 100,
    });
    if (u.role === 'harvester') harvester = index;
  }
  const hq = BUILDINGS.findIndex((b) => b.faction === f && b.role === 'hq');
  FACTIONS.push({
    index: f,
    id: raw.id,
    name: raw.name,
    colour: raw.colour,
    trim: raw.trim,
    buildRatePercent: raw.buildRatePercent,
    repairPercent: raw.repairPercent,
    formwork: raw.formwork,
    hq,
    harvester,
  });
}

RAW_FACTIONS.forEach((raw, f) => {
  for (const b of raw.buildings) if (b.later) addBuildingType(raw, f, b);
});

// What each building needs and trains, by id (the faction's own, or the test tank).
RAW_FACTIONS.forEach((raw, f) => {
  const typeOf = (id: string): number => BUILDINGS.findIndex((t) => t.faction === f && t.id === id);
  for (const b of raw.buildings) {
    const t = BUILDINGS[typeOf(b.id)]!;
    t.requires = b.requires.map((id) => {
      const k = typeOf(id);
      if (k < 0) throw new Error(`${raw.id}.${b.id} requires unknown ${id}`);
      return k;
    });
    t.trains = (b.trains ?? []).map((id) => {
      const u = UNITS.findIndex((x) => x.id === id && (x.faction === f || x.faction === -1));
      if (u < 0) throw new Error(`${raw.id}.${b.id} trains unknown ${id}`);
      return u;
    });
  }
});

checkWhole(map1Raw, 'map1');
export const MAP1 = map1Raw as unknown as MapDef;

export const FACTION_CIVIL = 0;
export const FACTION_MECHANICAL = 1;

/** Flat ground with nothing on it, for Battle lab fights: Map 1's size and start areas. */
export const OPEN_GROUND: MapDef = { ...MAP1, name: 'Open ground', blocks: [], forests: [], fields: [] };

/** Maps by number, as matches and saves name them. */
export const MAPS: readonly MapDef[] = [MAP1, OPEN_GROUND];
export const MAP_MAP1 = 0;
export const MAP_OPEN = 1;
