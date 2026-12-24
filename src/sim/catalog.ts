import civilRaw from '../../data/factions/civil.json';
import mechanicalRaw from '../../data/factions/mechanical.json';
import electricalRaw from '../../data/factions/electrical.json';
import chemicalRaw from '../../data/factions/chemical.json';
import techRaw from '../../data/tech.json';
import economyRaw from '../../data/economy.json';
import combatRaw from '../../data/combat.json';
import map1Raw from '../../data/maps/map1.json';
import map2Raw from '../../data/maps/map2.json';
import map3Raw from '../../data/maps/map3.json';
import map4Raw from '../../data/maps/map4.json';
import map5Raw from '../../data/maps/map5.json';
import map6Raw from '../../data/maps/map6.json';
import map7Raw from '../../data/maps/map7.json';
import map8Raw from '../../data/maps/map8.json';
import { buildGround, flipRect, flipsOf, type Ground, type Shape, type TerrainDef } from './terrain';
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
  | 'fence'
  | 'bank'
  | 'pad'
  | 'capstone'
  | 'wall'
  /** Stands on the map and belongs to whoever has an Engineer in it. */
  | 'tech';
/** 'tank' is any fighting unit; its look says how it is drawn. */
export type UnitRole = 'tank' | 'harvester';
/** What the Ability button does for a unit ('' for nothing). */
export type AbilityName = '' | 'digIn' | 'charge' | 'overdrive' | 'stim' | 'gasTrail' | 'emp' | 'dropPillbox' | 'burrow' | 'leap';
const ABILITIES: readonly string[] = ['digIn', 'charge', 'overdrive', 'stim', 'gasTrail', 'emp', 'dropPillbox', 'burrow', 'leap'];
/** Abilities that need a spot: a tap on the ground after the button. */
export const AIMED: ReadonlySet<string> = new Set(['burrow', 'leap']);
export type UnitLook = 'tank' | 'mech' | 'infantry' | 'harvester' | 'carrier' | 'artillery' | 'artilleryMech' | 'gyro' | 'drone' | 'duster' | 'crane' | 'borer' | 'colossus' | 'railgun';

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
  /** A defense's: it can't fire at anything nearer to its walls than this (0 for no such limit). */
  minRange: number;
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
  /** Chain lightning: how many more enemies a hit jumps to, one after the other. */
  chain: number;
  /** A spray: it hits everything within this angle either side of its aim (0 for a single shot). */
  cone: number;
  /** Radius of the gas cloud it leaves where it lands (0 for none). */
  gas: number;
  /** How long that cloud stays, in updates. */
  gasTicks: number;
  /** 1 for fists: drawn as a blow, not a shot. */
  melee: number;
  /** How long a unit it hits stays slowed, in updates. */
  slow: number;
  /** 1 when what it hits is corroded: it takes more damage from everything for a while. */
  corrode: number;
  /** Half the width of a beam that hits every enemy unit on its line, out to its full range (0 for a single shot). */
  pierce: number;
  /** 1 when rock doesn't stop its shots: artillery lobs over it, aircraft fire from above it. */
  over: number;
  /** A hit on a building also hits one soldier inside, with this share of the damage (0 for none). */
  garrisonPercent: number;
}

/** What a Capstone does to the square of tiles it hits (strikes.ts). */
export interface Strike {
  /** quake: leaves rubble that slows; slug: one blow; blackout: switches things off; plume: a cloud that hits once a second. */
  kind: 'quake' | 'slug' | 'blackout' | 'plume';
  name: string;
  /** One side of the square. */
  tiles: number;
  /** Damage, whatever the armor: to buildings, soldiers, and vehicles (for the plume, each second). */
  structure: number;
  infantry: number;
  vehicles: number;
  /** How long rubble or cloud stays, and how long things stay switched off. */
  staysTicks: number;
  offTicks: number;
  note: string;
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
  /** How far it sees, in tiles. */
  sight: number;
  /** How many soldiers can go inside and fire from it. */
  garrison: number;
  /** How far round it it clears enemy gas, in tiles (0 for not at all). */
  scrubTiles: number;
  /** How fast it heals its player's soldiers near it, in tenths of a percent of full HP a second (Catalyst Vats). */
  heals: number;
  /** 1 when it mends its player's vehicles near it (repair buildings, and the Tech Outpost). */
  mends: number;
  /** Scrap a second more for each salvage field its player's harvesters work in (Tech Oil Derrick). */
  regrow: number;
  /** The wall this one may be drawn over, to thicken it, or -1. */
  replaces: number;
  /** A Capstone's strike, or null. */
  strike: Strike | null;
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
  /** How fast a harvester unloads, in percent (100 is normal). */
  unloadPercent: number;
  look: UnitLook;
  /** Armor class (ARMOR_ values). */
  armor: number;
  /** Index in WEAPONS, or -1 for none. */
  weapon: number;
  /** A second weapon that finds its own targets (the Colossus Walker's flak), or -1. */
  second: number;
  /** Size for pushing apart, in sub-tiles. */
  radius: number;
  /** How fast the gun (or the soldier) turns to aim, steps per update. */
  turn: number;
  /** Ballistic damage taken, in percent (Exo Trooper 75). */
  ballisticTaken: number;
  /** How far it sees, in tiles. */
  sight: number;
  /** 1 when it kills enemy soldiers it drives over; 2 when it steps on light vehicles too. */
  crush: number;
  /** 1 for a harvester that crosses rough ground. */
  rough: number;
  ability: AbilityName;
  /** How many soldiers it carries. */
  carries: number;
  /** Building types its owner must have finished before it can be ordered (Tier 2 and 3). */
  requires: number[];
  /** Updates it must stand still before it can fire (Hammerfall Walker). */
  brace: number;
  /** HP it gets back a second, in tenths of a percent of full HP. */
  regen: number;
  /** 1 for a soldier too big to be run over. */
  uncrushable: number;
  /** HP a second it gives back to a damaged building near it (Concrete Pumper, Engineers). */
  patch: number;
  /** 1 for an Engineer: repairs the building it is sent to, and goes into tech buildings. */
  engineer: number;
  /** 1 for a Recovery Rig: mends vehicles near it and takes wrecks apart for Scrap. */
  rig: number;
  /** 1 for an aircraft that fires on the move, flying over its target again and again and leaving gas behind it (Crop Duster). */
  passes: number;
  /** How many vehicles a carrier can take in place of its soldiers (Sky Crane 1, Tunnel Boring Machine 2). */
  lifts: number;
}

export interface Faction {
  index: number;
  id: string;
  name: string;
  colour: string;
  trim: string;
  buildRatePercent: number;
  /** How fast its repair buildings mend vehicles, in percent (100 is normal). */
  vehicleRepairPercent: number;
  /** How fast its buildings are repaired, in percent (100 is normal). */
  repairPercent: number;
  /** 1 when defenses may go up near any of the faction's buildings (Rapid Formwork). */
  formwork: number;
  /** 1 when vehicles, mechs and turrets mend themselves out of combat (Field Maintenance). */
  fieldMaintenance: number;
  /** 1 when spare power speeds up powered defenses (Grid Surplus). */
  gridSurplus: number;
  /** 1 when its soldiers wear masks: gas does nothing to them. */
  masked: number;
  /** How fast its barracks train soldiers, in percent (100 is normal). */
  infantryRatePercent: number;
  /** 1 when its repair building also washes gas and Corrode off the units near it. */
  decon: number;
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
  bayTenthsPerSecond: number;
  bayCostPercent: number;
  wallMaxSegments: number;
}

export interface FieldDef {
  x: number;
  y: number;
  radius: number;
  amount: number;
}

/** A tech building of a map: its type in BUILDINGS and its top-left tile. */
export interface TechDef {
  type: number;
  x: number;
  y: number;
}

export interface MapDef {
  name: string;
  width: number;
  height: number;
  /** Around each player's HQ. */
  starts: readonly [Rect, Rect, ...Rect[]];
  /** Top-left tile of each start's HQ, two to eight (on a map for two or four, the second one is across from the first). */
  hq: readonly [readonly [number, number], readonly [number, number], ...(readonly [number, number])[]];
  /** On a map for four: the player who is player 0's ally in two against two, or 0. */
  ally: number;
  /** Where each side's army stands in the Battle lab, or null for either side of the middle. */
  lab: readonly [readonly [number, number], readonly [number, number]] | null;
  fields: readonly FieldDef[];
  tech: readonly TechDef[];
  /** The ground, tile by tile. */
  ground: Ground;
  /** The shapes the ground was made from, for drawing it. */
  shapes: MapShapes;
}

/** A map's data file: its terrain, and shapes that only change how the ground looks. */
export interface MapShapes extends TerrainDef {
  name: string;
  look: string;
  hq: readonly [number, number];
  /** Maps for five or more: starts of their own after those `hq` gives, each with its copies. */
  more?: readonly (readonly [number, number])[];
  /** Maps for four: which copy of the start is the ally's (see MapDef). */
  ally?: number;
  /** For maps whose middle is water: the tiles the two armies of the Battle lab stand round. */
  lab?: readonly [readonly [number, number], readonly [number, number]];
  fields: readonly FieldDef[];
  /** Tech buildings by id (data/tech.json) and top-left tile. Like the fields, copied for every start; one that is its own copy stands there once. */
  tech?: readonly { id: string; x: number; y: number }[];
  paved?: readonly Rect[];
  roads?: readonly Shape[];
}

interface RawWeapon {
  type: string;
  damage: number;
  range: number;
  minRange?: number;
  reload: number;
  speed: number;
  splash?: number;
  ground?: number;
  air?: number;
  airPercent?: number;
  buildingsOnly?: number;
  fuse?: number;
  chain?: number;
  cone?: number;
  gas?: number;
  gasTicks?: number;
  melee?: number;
  slow?: number;
  corrode?: number;
  pierce?: number;
  over?: number;
  garrisonPercent?: number;
}

interface RawFaction {
  id: string;
  name: string;
  colour: string;
  trim: string;
  buildRatePercent: number;
  repairPercent: number;
  formwork: number;
  fieldMaintenance?: number;
  gridSurplus?: number;
  vehicleRepairPercent?: number;
  masked?: number;
  infantryRatePercent?: number;
  decon?: number;
  units: {
    id: string;
    name: string;
    role: string;
    cost: number;
    hp: number;
    speed: number;
    load?: number;
    unloadPercent?: number;
    look?: string;
    armor?: string;
    radius?: number;
    turn?: number;
    ballisticTaken?: number;
    sight?: number;
    crush?: number;
    rough?: number;
    ability?: string;
    carries?: number;
    /** For units added after 0.13.0, as for buildings: they go after everything older. */
    later?: number;
    requires?: string[];
    brace?: number;
    regen?: number;
    uncrushable?: number;
    patch?: number;
    engineer?: number;
    rig?: number;
    passes?: number;
    lifts?: number;
    weapon?: RawWeapon;
    second?: RawWeapon;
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
    /**
     * For buildings added after 0.8.5: they go at the end of the list, in this order (1 for 0.8.6, 2 for 0.12.0, 3 for 0.13.0, 4 for 0.17.0, 5 for 0.18.0, 6 for 0.19.0, 7 for 0.20.0, 8 for 0.21.0, 9 for the Engineers),
     * so older saves keep their type numbers. Give anything new the next number.
     */
    later?: number;
    trains?: string[];
    sight?: number;
    garrison?: number;
    replaces?: string;
    scrubTiles?: number;
    heals?: number;
    strike?: Strike;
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
  /** Full health of a bridge in a match where they can be destroyed. */
  bridgeHp: number;
  /** The most units of all players together, shared out equally. */
  unitsInAll: number;
  /** Fog of war: how often sight is worked out, and sight in tiles for whatever doesn't give its own. */
  fog: { everyTicks: number; unitSight: number; buildingSight: number; risingSight: number };
  /** By rank: recruit, Veteran, Elite. */
  veterancy: { atPercentOfCost: number[]; damagePercent: number[]; hpPercent: number[]; healPercentPerSecond: number[] };
  /** Crushing: how near the middle of the vehicle a soldier dies (sub-tiles), and the least speed that crushes. */
  crush: { reach: number; minSpeed: number };
  digIn: { armorPercent: number; cooldownTicks: number };
  overdrive: { ticks: number; cooldownTicks: number; ratePercent: number; hpCostPercent: number };
  charge: { seekTiles: number };
  /** Gas: how long a cloud stays, and what it does to a soldier without a mask in it, every so many updates. */
  gas: { ticks: number; everyTicks: number; damage: number };
  /** Corrode: how long it lasts, and the damage taken meanwhile, in percent. */
  corrode: { ticks: number; percent: number };
  /** Stim (Stim Runner). */
  stim: { ticks: number; cooldownTicks: number; speedPercent: number };
  /** Gas trail (Fume Carrier): how long it leaves gas behind it, how often, and how wide (sub-tiles). */
  gasTrail: { ticks: number; cooldownTicks: number; everyTicks: number; radius: number };
  /** The EMP Van's pulse: how far it reaches (sub-tiles), and how long enemy vehicles and defenses stay off. */
  emp: { radius: number; ticks: number; cooldownTicks: number };
  /**
   * Capacitor Bank: how long it keeps defenses at full rate while power is short, how many updates
   * of enough power win back one of those, and its Surge (defenses fire `surgePercent` faster).
   */
  bank: { backupTicks: number; refillTicks: number; surgePercent: number; surgeTicks: number; cooldownTicks: number };
  /** Crop Duster: how long it flies straight on after passing over its target, and the gas it leaves while within `reach` of it (sub-tiles). */
  duster: { onTicks: number; reach: number; everyTicks: number; radius: number; gasTicks: number };
  /** The Sky Crane's Pillbox: how long its Helipad takes to hook up the next one, and how near it must be (sub-tiles). */
  dropPillbox: { cooldownTicks: number; radius: number };
  /** Tunnel Boring Machine: how long it is under the ground, and for how long the ground shakes before it comes up. The cooldown runs from the start. */
  burrow: { ticks: number; cooldownTicks: number; shakeTicks: number };
  /** Apex Mutant: how far it leaps (sub-tiles) and how long that takes, from how far away it leaps at a target of its own accord, and where it lands, how long enemy vehicles within `radius` are stunned. */
  leap: { range: number; ticks: number; cooldownTicks: number; from: number; radius: number; stunTicks: number };
  /** Capstones: how long they charge, and the warning before a strike hits. A computer builds one from capstoneTicks on (opponent), and strikes where buildings worth more than leastWorth stand; an HQ counts as hqWorth. A strike takes at most hqPercent of an HQ's full HP, so that one alone never ends a match. */
  strikes: { chargeTicks: number; delayTicks: number; leastWorth: number; hqWorth: number; hqPercent: number };
  /** How far from its spot a Sky Crane looks for ground to set its load down on, and a Tunnel Boring Machine or an Apex Mutant for ground to come out on (tiles). */
  landingTiles: number;
  /** How fast a slowed unit drives, in percent. */
  slowPercent: number;
  /** How near a Concrete Pumper must be to a building to patch it (sub-tiles). */
  patchRadius: number;
  /** Destroyed vehicles leave wrecks: how long they lie, and the Scrap in them as a share of the unit's price. */
  wrecks: { ticks: number; scrapPercent: number };
  /** Recovery Rig: how far it works, how fast it mends (tenths of a percent of full HP) and takes wrecks apart, and how far an idle one goes for a wreck. */
  rig: { radius: number; tenthsPerSecond: number; scrapPerSecond: number; seekRadius: number };
  /** Research, in the order of their bits in Player.upgrades: more HP, more speed, faster fire. For every vehicle and mech of the player. */
  upgrades: { id: string; name: string; at: string; cost: number; percent: number; note: string }[];
  /** Carriers: how near a soldier must come to climb in (sub-tiles, between their edges), and the share of its HP it keeps when the carrier is destroyed. */
  carrier: { boardReach: number; wreckHpPercent: number };
  /** Chain lightning: how far it jumps (sub-tiles), and the share of the damage the next target takes. */
  chain: { radius: number; damagePercent: number };
  /** Grid Surplus: every perPower spare power makes powered defenses fire ratePercent faster, up to maxPercent. */
  gridSurplus: { perPower: number; ratePercent: number; maxPercent: number };
  /** Live fences: how far apart two pylons link (tiles), and the electric damage to vehicles in one, every so many updates. */
  fence: { linkTiles: number; everyTicks: number; damage: number };
  /** How much farther weapons reach from high ground at a target on low ground (sub-tiles). */
  highGroundRange: number;
  /** Patrols: how far from its patrol a unit chases (sub-tiles), and how long it holds for a fight in which nobody fires. */
  patrol: { leash: number; giveUpTicks: number };
  /** Field Maintenance: the wait after firing or taking damage, and how much of full HP it gives back a second, in tenths of a percent. */
  maintenance: { delayTicks: number; tenthsPerSecond: number };
  opponent: { firstWaveTicks: number; waveTicks: number; waveBase: number; waveGrowth: number; gatherTiles: number; allOutTicks: number; techTicks: number; harvesterTicks: number; harvesters: number; antiAir: number; topTicks: number; capstoneTicks: number };
  /** How fast what is left of a player who is out goes. */
  fall: { buildingsPerTick: number; unitsPerTick: number };
  lab: { maxPerSide: number; startGapTiles: number; attackDelayTicks: number };
}
checkWhole(combatRaw, 'combat');
export const COMBAT = combatRaw as unknown as Combat;

export const WEAPONS: Weapon[] = [];

function makeWeapon(raw: RawWeapon, index: number, path: string): Weapon {
  const type = COMBAT.damageTypes.indexOf(raw.type);
  if (type < 0) throw new Error(`${path}: unknown damage type ${raw.type}`);
  return {
    index,
    type,
    damage: raw.damage,
    range: raw.range,
    minRange: raw.minRange ?? 0,
    reload: raw.reload,
    speed: raw.speed,
    splash: raw.splash ?? 0,
    ground: raw.ground ?? 1,
    air: raw.air ?? 0,
    airPercent: raw.airPercent ?? 100,
    buildingsOnly: raw.buildingsOnly ?? 0,
    fuse: raw.fuse ?? 0,
    chain: raw.chain ?? 0,
    cone: raw.cone ?? 0,
    gas: raw.gas ?? 0,
    gasTicks: raw.gasTicks ?? COMBAT.gas.ticks,
    melee: raw.melee ?? 0,
    slow: raw.slow ?? 0,
    corrode: raw.corrode ?? 0,
    pierce: raw.pierce ?? 0,
    over: raw.over ?? 0,
    garrisonPercent: raw.garrisonPercent ?? 0,
  };
}

function addWeapon(raw: RawWeapon | undefined, path: string): number {
  if (!raw) return -1;
  return WEAPONS.push(makeWeapon(raw, WEAPONS.length, path)) - 1;
}

/** What a live fence does to a vehicle in it. Never fired, so it isn't in WEAPONS. */
export const FENCE_SHOCK = makeWeapon({ type: 'electric', damage: COMBAT.fence.damage, range: 0, reload: 0, speed: 0 }, -1, 'fence');

function armorOf(name: string | undefined, path: string): number {
  const a = COMBAT.armorClasses.indexOf(name ?? 'heavy');
  if (a < 0) throw new Error(`${path}: unknown armor ${name}`);
  return a;
}

function abilityOf(name: string | undefined, path: string): AbilityName {
  if (name === undefined) return '';
  if (!ABILITIES.includes(name)) throw new Error(`${path}: unknown ability ${name}`);
  return name as AbilityName;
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
    unloadPercent: 100,
    look: 'tank',
    armor: ARMOR_HEAVY,
    // The Phase 1 tank's own gun, used only by the stress test and tank battle.
    weapon: addWeapon({ type: 'explosive', damage: 20, range: 9216, reload: 30, speed: 1536 }, 'testTank'),
    second: -1,
    radius: 820,
    turn: 128,
    ballisticTaken: 100,
    sight: COMBAT.fog.unitSight,
    crush: 0,
    rough: 0,
    ability: '',
    carries: 0,
    requires: [],
    brace: 0,
    regen: 0,
    uncrushable: 0,
    patch: 0,
    engineer: 0,
    rig: 0,
    passes: 0,
    lifts: 0,
  },
];

const RAW_FACTIONS = [civilRaw, mechanicalRaw, electricalRaw, chemicalRaw] as unknown as RawFaction[];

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
    sight: b.sight ?? COMBAT.fog.buildingSight,
    garrison: b.garrison ?? 0,
    scrubTiles: b.scrubTiles ?? 0,
    heals: b.heals ?? 0,
    mends: b.role === 'repair' ? 1 : 0,
    regrow: 0,
    replaces: -1, // below
    strike: b.strike ?? null,
  });
}

function addUnitType(raw: RawFaction, f: number, u: RawFaction['units'][number]): void {
  UNITS.push({
    index: UNITS.length,
    id: u.id,
    name: u.name,
    faction: f,
    role: u.role as UnitRole,
    cost: u.cost,
    hp: u.hp,
    speed: u.speed,
    load: u.load ?? 0,
    unloadPercent: u.unloadPercent ?? 100,
    look: (u.look ?? 'tank') as UnitLook,
    armor: armorOf(u.armor, `${raw.id}.${u.id}`),
    weapon: addWeapon(u.weapon, `${raw.id}.${u.id}`),
    second: addWeapon(u.second, `${raw.id}.${u.id}`),
    radius: u.radius ?? 820,
    turn: u.turn ?? 128,
    ballisticTaken: u.ballisticTaken ?? 100,
    sight: u.sight ?? COMBAT.fog.unitSight,
    crush: u.crush ?? 0,
    rough: u.rough ?? 0,
    ability: abilityOf(u.ability, `${raw.id}.${u.id}`),
    carries: u.carries ?? 0,
    requires: [], // below, once every building is there
    brace: u.brace ?? 0,
    regen: u.regen ?? 0,
    uncrushable: u.uncrushable ?? 0,
    patch: u.patch ?? 0,
    engineer: u.engineer ?? 0,
    rig: u.rig ?? 0,
    passes: u.passes ?? 0,
    lifts: u.lifts ?? 0,
  });
}

/** Adds a faction with its units and buildings, those of later steps left out. */
function addFaction(raw: RawFaction): void {
  checkWhole(raw, raw.id);
  const f = FACTIONS.length;
  for (const b of raw.buildings) if (!b.later) addBuildingType(raw, f, b);
  let harvester = -1;
  for (const u of raw.units) {
    if (u.later) continue;
    addUnitType(raw, f, u);
    if (u.role === 'harvester') harvester = UNITS.length - 1;
  }
  FACTIONS.push({
    index: f,
    id: raw.id,
    name: raw.name,
    colour: raw.colour,
    trim: raw.trim,
    buildRatePercent: raw.buildRatePercent,
    repairPercent: raw.repairPercent,
    vehicleRepairPercent: raw.vehicleRepairPercent ?? 100,
    formwork: raw.formwork,
    fieldMaintenance: raw.fieldMaintenance ?? 0,
    gridSurplus: raw.gridSurplus ?? 0,
    masked: raw.masked ?? 0,
    infantryRatePercent: raw.infantryRatePercent ?? 100,
    decon: raw.decon ?? 0,
    hq: -1, // below
    harvester,
  });
}

/** Adds the units and buildings that came in step `later`. */
function addLater(later: number): void {
  RAW_FACTIONS.forEach((raw, f) => {
    for (const u of raw.units) if (u.later === later) addUnitType(raw, f, u);
    for (const b of raw.buildings) if (b.later === later) addBuildingType(raw, f, b);
  });
}

// Saves name units, buildings and weapons by number, so everything new comes after all that was there before.
for (const raw of RAW_FACTIONS.slice(0, 3)) addFaction(raw);
addLater(1);
addLater(2);
addFaction(RAW_FACTIONS[3]!);
addLater(3);
addLater(4);
addLater(5);
addLater(6);
addLater(7);
addLater(8);
addLater(9);
// Tech buildings belong to no faction. Units and buildings of later steps go below them.
checkWhole(techRaw, 'tech');
export const TECH: { holdPercent: number; restTenths: number } = techRaw;
for (const b of techRaw.buildings as { id: string; name: string; size: number[]; hp: number; sight: number; heals?: number; mends?: number; regrow?: number }[]) {
  BUILDINGS.push({
    index: BUILDINGS.length,
    id: b.id,
    name: b.name,
    faction: -1,
    role: 'tech',
    w: b.size[0]!,
    h: b.size[1]!,
    cost: 0,
    power: 0,
    hp: b.hp,
    tier: 0,
    requires: [],
    max: 0,
    trains: [],
    weapon: -1,
    sight: b.sight,
    garrison: 1,
    scrubTiles: 0,
    heals: b.heals ?? 0,
    mends: b.mends ?? 0,
    regrow: b.regrow ?? 0,
    replaces: -1,
    strike: null,
  });
}
for (const fac of FACTIONS) fac.hq = BUILDINGS.findIndex((b) => b.faction === fac.index && b.role === 'hq');

// What each building needs and trains, by id (the faction's own, or the test tank).
RAW_FACTIONS.forEach((raw, f) => {
  const typeOf = (id: string): number => BUILDINGS.findIndex((t) => t.faction === f && t.id === id);
  const needs = (who: string, ids: string[]): number[] =>
    ids.map((id) => {
      const k = typeOf(id);
      if (k < 0) throw new Error(`${raw.id}.${who} requires unknown ${id}`);
      return k;
    });
  for (const u of raw.units) UNITS.find((x) => x.faction === f && x.id === u.id)!.requires = needs(u.id, u.requires ?? []);
  for (const b of raw.buildings) {
    const t = BUILDINGS[typeOf(b.id)]!;
    t.requires = needs(b.id, b.requires);
    if (b.replaces) t.replaces = needs(b.id, [b.replaces])[0]!;
    t.trains = (b.trains ?? []).map((id) => {
      const u = UNITS.findIndex((x) => x.id === id && (x.faction === f || x.faction === -1));
      if (u < 0) throw new Error(`${raw.id}.${b.id} trains unknown ${id}`);
      return u;
    });
  }
});

/** Ranks a unit can earn. */
export const RANK_RECRUIT = 0;
export const RANK_VETERAN = 1;
export const RANK_ELITE = 2;
export const RANK_NAMES = ['', 'Veteran', 'Elite'] as const;

/** Numbers in COMBAT.upgrades, and bits in Player.upgrades. */
export const UPGRADE_ARMOR = 0;
export const UPGRADE_SPEED = 1;
export const UPGRADE_FIRE = 2;

/** Full hit points of a unit type at a rank, with or without Plated Armor. */
export function fullHp(type: number, rank: number, plated = false): number {
  const hp = Math.trunc((UNITS[type]!.hp * COMBAT.veterancy.hpPercent[rank]!) / 100);
  return plated ? Math.trunc((hp * (100 + COMBAT.upgrades[UPGRADE_ARMOR]!.percent)) / 100) : hp;
}

/** Whether a unit type is an aircraft. */
export function flies(type: number): boolean {
  return UNITS[type]!.armor === ARMOR_AIR;
}

/** Whether a unit is a soldier of a size that fits into buildings and carriers: not an Apex Mutant. */
export function fitsIn(type: number): boolean {
  return UNITS[type]!.look === 'infantry' && UNITS[type]!.armor === ARMOR_INFANTRY;
}

/** The places unit type `type` takes in a carrier of type `carrier`: one for a soldier, an equal share for a vehicle where it takes them, or 0 when it can't come along. */
export function placesFor(type: number, carrier: number): number {
  const { carries, lifts } = UNITS[carrier]!;
  if (fitsIn(type)) return 1;
  const u = UNITS[type]!;
  // No aircraft, nothing that carries others itself, and no Apex Mutant.
  return lifts === 0 || u.look === 'infantry' || flies(type) || u.carries > 0 ? 0 : Math.trunc(carries / lifts);
}

/** Whether a unit can go inside a building that takes a garrison: soldiers with a gun (not charges). */
export function canGarrison(type: number): boolean {
  const u = UNITS[type]!;
  return fitsIn(type) && u.weapon >= 0 && !WEAPONS[u.weapon]!.buildingsOnly;
}

/** Whether a unit of type `unit` can go into building type `building`: Engineers into tech buildings, soldiers with a gun into the others that have room. */
export function goesInto(unit: number, building: number): boolean {
  const t = BUILDINGS[building]!;
  return t.garrison > 0 && (t.role === 'tech' ? UNITS[unit]!.engineer === 1 : canGarrison(unit));
}

/** Tiles along one side of an HQ. */
const HQ_TILES = 4;
/** A field this near its own copy (tiles) is the same field. */
const SAME_FIELD = 5;

/** A map ready to play, from its data file. */
export function makeMap(raw: MapShapes): MapDef {
  checkWhole(raw, raw.name);
  const { width, height } = raw;
  const flips = flipsOf(raw);
  // The other start is across from the first, even where the ground isn't the same turned.
  const starts: Rect[] = [];
  for (const [x, y] of [raw.hq, ...(raw.more ?? [])]) {
    for (const flip of flipsOf({ ...raw, turned: 1 })) {
      const s = flipRect(raw, [x, y, HQ_TILES, HQ_TILES], flip);
      // A start on the middle line is its own copy.
      if (!starts.some((o) => o[0] === s[0] && o[1] === s[1])) starts.push(s);
    }
  }
  const fields = [...raw.fields];
  for (const [across, down] of flips.slice(1)) {
    for (const f of raw.fields) {
      const x = across ? width - 1 - f.x : f.x;
      const y = down ? height - 1 - f.y : f.y;
      if (fields.every((g) => (g.x - x) * (g.x - x) + (g.y - y) * (g.y - y) > SAME_FIELD * SAME_FIELD)) fields.push({ ...f, x, y });
    }
  }
  const tech: TechDef[] = [];
  for (const flip of flips) {
    for (const d of raw.tech ?? []) {
      const t = BUILDINGS.find((b) => b.role === 'tech' && b.id === d.id);
      if (!t) throw new Error(`${raw.name}: unknown tech building ${d.id}`);
      const [x, y] = flipRect(raw, [d.x, d.y, t.w, t.h], flip);
      const taken = tech.some((o) => x < o.x + BUILDINGS[o.type]!.w && o.x < x + t.w && y < o.y + BUILDINGS[o.type]!.h && o.y < y + t.h);
      if (!taken) tech.push({ type: t.index, x, y });
    }
  }
  return {
    name: raw.name,
    width,
    height,
    starts: starts as unknown as MapDef['starts'],
    hq: starts.map(([x, y]) => [x, y] as const) as unknown as MapDef['hq'],
    ally: raw.ally ?? 0,
    lab: raw.lab ?? null,
    fields,
    tech,
    ground: buildGround(raw),
    shapes: raw,
  };
}

/** Whether a map is for four players or more. */
export function isForFour(map: MapDef): boolean {
  return map.hq.length > 2;
}

/** The side of each player on a map (MatchSetup.sides), or undefined on a map for two. */
export function sidesOn(map: MapDef, teams: boolean): number[] | undefined {
  if (!isForFour(map)) return undefined;
  return map.hq.map((_, p) => (teams ? (p === 0 || p === map.ally ? 0 : 1) : p));
}

/** The most players in a match: the rules keep a bit for each side in a byte. */
export const MAX_PLAYERS = 8;

/** The most units each of `players` can have: together no more than `unitsInAll`. */
export function playerCapOf(players: number): number {
  return Math.min(COMBAT.playerUnitCap, Math.trunc(COMBAT.unitsInAll / players));
}

/** Room for units in a match on a map: a few more than the players can have. */
export function unitCapOf(map: MapDef, players = map.hq.length): number {
  return players * (playerCapOf(players) + (ECONOMY.unitCap >> 1) - COMBAT.playerUnitCap);
}

/** The most units a side of the Battle lab can have on a map: with those of two players on a map for four or more, as many as four players have. */
export function labCapOf(map: MapDef): number {
  return (COMBAT.lab.maxPerSide * Math.min(4, map.hq.length)) >> 1;
}

export const MAP1 = makeMap(map1Raw as unknown as MapShapes);

export const FACTION_CIVIL = 0;
export const FACTION_MECHANICAL = 1;
export const FACTION_ELECTRICAL = 2;
export const FACTION_CHEMICAL = 3;

/** Flat ground with nothing on it, for Battle lab fights. */
export const OPEN_GROUND = makeMap({ name: 'Open ground', look: 'snow', width: 128, height: 128, turned: 1, hq: [10, 104], fields: [] });

/** Maps by number, as matches and saves name them. */
export const MAPS: readonly MapDef[] = [
  MAP1,
  OPEN_GROUND,
  makeMap(map2Raw as unknown as MapShapes),
  makeMap(map3Raw as unknown as MapShapes),
  makeMap(map4Raw as unknown as MapShapes),
  makeMap(map5Raw as unknown as MapShapes),
  makeMap(map6Raw as unknown as MapShapes),
  makeMap(map7Raw as unknown as MapShapes),
  makeMap(map8Raw as unknown as MapShapes),
];
export const MAP_MAP1 = 0;
export const MAP_OPEN = 1;
/** Canyon Crossing, the first map for four players. */
export const MAP_CANYON = 4;
/** Timber Valley, the second. */
export const MAP_TIMBER = 5;
/** The maps for five, six and eight. */
export const MAP_CRATER = 6;
export const MAP_DELTA = 7;
export const MAP_JUNCTION = 8;
