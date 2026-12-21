import civilRaw from '../../data/factions/civil.json';
import mechanicalRaw from '../../data/factions/mechanical.json';
import economyRaw from '../../data/economy.json';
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
  | 'wall';
export type UnitRole = 'tank' | 'builder' | 'harvester';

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
  /** Builders: repair speed in percent (100 is normal). */
  repairPercent: number;
}

export interface Faction {
  index: number;
  id: string;
  name: string;
  colour: string;
  trim: string;
  buildRatePercent: number;
  /** 1 when defenses may go up near any of the faction's buildings (Rapid Formwork). */
  formwork: number;
  hq: number;
  builder: number;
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
  queueLength: number;
  repairBasis: number;
  nextSiteRadius: number;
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

interface RawFaction {
  id: string;
  name: string;
  colour: string;
  trim: string;
  buildRatePercent: number;
  formwork: number;
  units: { id: string; name: string; role: string; cost: number; hp: number; speed: number; load?: number; repairPercent?: number }[];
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
    trains?: string[];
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
    repairPercent: 0,
  },
];

for (const raw of [civilRaw, mechanicalRaw] as unknown as RawFaction[]) {
  checkWhole(raw, raw.id);
  const f = FACTIONS.length;
  const first = BUILDINGS.length;
  const byId = new Map<string, number>();
  raw.buildings.forEach((b, k) => byId.set(b.id, first + k));
  for (const b of raw.buildings) {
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
      requires: b.requires.map((id) => {
        const t = byId.get(id);
        if (t === undefined) throw new Error(`${raw.id}.${b.id} requires unknown ${id}`);
        return t;
      }),
      max: b.max ?? 0,
      trains: [],
    });
  }
  let builder = -1;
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
      repairPercent: u.repairPercent ?? 100,
    });
    if (u.role === 'builder') builder = index;
    if (u.role === 'harvester') harvester = index;
  }
  // What each building trains, by unit id (the faction's own units, or the test tank).
  raw.buildings.forEach((b, k) => {
    BUILDINGS[first + k]!.trains = (b.trains ?? []).map((id) => {
      const u = UNITS.findIndex((t) => t.id === id && (t.faction === f || t.faction === -1));
      if (u < 0) throw new Error(`${raw.id}.${b.id} trains unknown ${id}`);
      return u;
    });
  });
  const hq = BUILDINGS.findIndex((b) => b.faction === f && b.role === 'hq');
  FACTIONS.push({
    index: f,
    id: raw.id,
    name: raw.name,
    colour: raw.colour,
    trim: raw.trim,
    buildRatePercent: raw.buildRatePercent,
    formwork: raw.formwork,
    hq,
    builder,
    harvester,
  });
}

checkWhole(map1Raw, 'map1');
export const MAP1 = map1Raw as unknown as MapDef;

export const FACTION_CIVIL = 0;
export const FACTION_MECHANICAL = 1;
