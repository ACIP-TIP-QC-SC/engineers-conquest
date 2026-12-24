import { ECONOMY, FACTIONS, MAPS, MAX_PLAYERS, type MapDef } from '../sim/catalog';
import { LEVELS } from '../sim/computer';
import { defaultSetup, type MatchSetup } from '../sim/world';
import { PALETTE } from './players';

/**
 * What is chosen on the skirmish setup screen, and the match it makes. No page here,
 * so that it can be tested by itself (setup-screen.ts shows it).
 */

/** Row.who: nobody plays there. Else 0 for the player (row 0, always) or a computer's level from 1 on. */
export const CLOSED = -1;
/** Row.team: on their own. */
export const NO_TEAM = -1;
export const TEAMS: readonly { sign: string; name: string }[] = [
  { sign: 'α', name: 'Alpha' },
  { sign: 'β', name: 'Beta' },
  { sign: 'Ω', name: 'Omega' },
  { sign: 'ε', name: 'Epsilon' },
  { sign: 'γ', name: 'Gamma' },
];

export interface Row {
  who: number;
  /** Index in FACTIONS. */
  faction: number;
  /** Index in PALETTE; no two rows have the same. */
  colour: number;
  /** Index in the map's `hq`; no two rows on a map have the same. */
  start: number;
  /** Index in TEAMS, or NO_TEAM. */
  team: number;
}

/** How the teams are made: by hand, none, or two that are as even as can be. */
export type GameType = 'battle' | 'free' | 'alliance';
export type MapSort = 'name' | 'nameDown' | 'players' | 'playersDown';

export const SPEEDS: readonly { name: string; percent: number }[] = [
  { name: 'Slow', percent: 75 },
  { name: 'Medium', percent: 100 },
  { name: 'Fast', percent: 150 },
];
/** The starting Scrap to choose from. */
export const CREDITS: readonly number[] = [2500, 5000, 7500, 10000, 12500, 15000, 17500, 20000];

export interface Skirmish {
  /** Always MAX_PLAYERS rows; a map uses as many as it has starts. */
  rows: Row[];
  /** Index in MAPS. */
  map: number;
  type: GameType;
  sort: MapSort;
  short: boolean;
  crates: boolean;
  capstones: boolean;
  allyBuild: boolean;
  bridges: boolean;
  instant: boolean;
  /** Index in SPEEDS. */
  speed: number;
  credits: number;
}

/** You green, then red, blue, yellow and the rest. */
const FIRST_COLOURS = [3, 1, 0, 2, 4, 5, 6, 7];

export function freshSkirmish(): Skirmish {
  return {
    rows: Array.from({ length: MAX_PLAYERS }, (_, k) => ({ who: k === 0 ? 0 : 2, faction: k % FACTIONS.length, colour: FIRST_COLOURS[k]!, start: k, team: k % 2 })),
    map: 0,
    type: 'battle',
    sort: 'players',
    short: false,
    crates: false,
    capstones: true,
    allyBuild: false,
    bridges: false,
    instant: true,
    speed: 1,
    credits: ECONOMY.startScrap,
  };
}

/** The maps with salvage fields: those a base-building match can be played on. */
export function matchMaps(): number[] {
  return MAPS.flatMap((m, k) => (m.fields.length > 0 ? [k] : []));
}

export function sortedMaps(sort: MapSort): number[] {
  const byName = (a: number, b: number): number => MAPS[a]!.name.localeCompare(MAPS[b]!.name);
  const list = matchMaps().sort((a, b) => (sort.startsWith('players') ? MAPS[a]!.hq.length - MAPS[b]!.hq.length || byName(a, b) : byName(a, b)));
  return sort === 'nameDown' ? list.reverse() : sort === 'playersDown' ? list.sort((a, b) => MAPS[b]!.hq.length - MAPS[a]!.hq.length || byName(a, b)) : list;
}

export function mapOf(s: Skirmish): MapDef {
  return MAPS[s.map]!;
}

/** The rows that this map has room for. */
export function rowsOf(s: Skirmish): Row[] {
  return s.rows.slice(0, mapOf(s).hq.length);
}

/** The rows somebody plays, you first. */
export function playing(s: Skirmish): Row[] {
  return rowsOf(s).filter((r) => r.who !== CLOSED);
}

/** Reads what was saved, whatever state it is in. */
export function readSkirmish(saved: unknown): Skirmish {
  const s = freshSkirmish();
  const from = (saved && typeof saved === 'object' ? saved : {}) as Partial<Skirmish>;
  const whole = (v: unknown, low: number, high: number, or: number): number => (Number.isInteger(v) && (v as number) >= low && (v as number) <= high ? (v as number) : or);
  s.rows.forEach((r, k) => {
    const was: Partial<Row> = (Array.isArray(from.rows) ? from.rows[k] : null) ?? {};
    r.who = k === 0 ? 0 : whole(was.who, CLOSED, LEVELS.length, r.who) || r.who;
    r.faction = whole(was.faction, 0, FACTIONS.length - 1, r.faction);
    r.team = whole(was.team, NO_TEAM, TEAMS.length - 1, r.team);
    r.start = whole(was.start, 0, MAX_PLAYERS - 1, r.start);
  });
  const colours = s.rows.map((r, k) => whole((Array.isArray(from.rows) ? from.rows[k] : null)?.colour, 0, PALETTE.length - 1, r.colour));
  if (new Set(colours).size === colours.length) s.rows.forEach((r, k) => (r.colour = colours[k]!));
  if (matchMaps().includes(from.map as number)) s.map = from.map!;
  if (['battle', 'free', 'alliance'].includes(from.type as string)) s.type = from.type!;
  if (['name', 'nameDown', 'players', 'playersDown'].includes(from.sort as string)) s.sort = from.sort!;
  for (const key of ['short', 'crates', 'capstones', 'allyBuild', 'bridges', 'instant'] as const) if (typeof from[key] === 'boolean') s[key] = from[key];
  s.speed = whole(from.speed, 0, SPEEDS.length - 1, s.speed);
  if (CREDITS.includes(from.credits as number)) s.credits = from.credits!;
  const starts = rowsOf(s).map((r) => r.start);
  if (new Set(starts).size !== starts.length || starts.some((k) => k >= starts.length)) placeTeams(s);
  return s;
}

/** The settings of the menu from before 0.31.0. */
export interface OldMenu {
  faction?: number;
  enemy?: number;
  map?: number;
  teams?: boolean;
  capstones?: boolean;
  level?: number;
  others?: number[];
}

/** The same choices as in the old menu. */
export function fromOldMenu(old: OldMenu): Skirmish {
  const s = readSkirmish({ map: old.map, capstones: old.capstones });
  const four = mapOf(s).hq.length > 2;
  // The old menu listed the ally first; here every other row is one.
  const factions = four ? [old.faction, old.others?.[1], old.others?.[0], old.others?.[2]] : [old.faction, old.enemy];
  s.rows.forEach((r, k) => {
    if (k > 0 && LEVELS[(old.level ?? 0) - 1]) r.who = old.level!;
    if (FACTIONS[factions[k] ?? -1]) r.faction = factions[k]!;
  });
  if (four && old.teams === false) setType(s, 'free');
  return s;
}

/** Gives a row the colour or start `value`; whoever had it gets the row's own. */
export function take(s: Skirmish, row: number, what: 'colour' | 'start', value: number): void {
  const all = what === 'start' ? rowsOf(s) : s.rows;
  const mine = all[row]!;
  const other = all.find((r) => r !== mine && r[what] === value);
  if (other) other[what] = mine[what];
  mine[what] = value;
}

export function setMap(s: Skirmish, map: number): void {
  s.map = map;
  setType(s, s.type);
  placeTeams(s);
}

export function setTeam(s: Skirmish, row: number, team: number): void {
  s.rows[row]!.team = team;
  s.type = 'battle';
}

/** Free for all takes everybody out of their teams, Team alliance makes two; Battle leaves them, or gives every other one back. */
export function setType(s: Skirmish, type: GameType): void {
  const was = s.type;
  s.type = type;
  if (type === 'free') for (const r of s.rows) r.team = NO_TEAM;
  else if (type === 'alliance') {
    playing(s).forEach((r, k) => (r.team = k % 2));
    placeTeams(s);
  } else if (was === 'free') s.rows.forEach((r, k) => (r.team = k % 2));
}

/** Gives every row a start of this map, with those of a team beside each other. Your start stays if the map has it. */
export function placeTeams(s: Skirmish): void {
  const map = mapOf(s);
  const rows = rowsOf(s);
  const home = rows[0]!.start < rows.length ? rows[0]!.start : 0;
  const around = [...map.hq.keys()].map((k) => ({ k, turn: Math.atan2(map.hq[k]![1] - map.height / 2, map.hq[k]![0] - map.width / 2) }));
  const from = around[home]!.turn;
  let order = around.sort((a, b) => ((a.turn - from + 4 * Math.PI) % (2 * Math.PI)) - ((b.turn - from + 4 * Math.PI) % (2 * Math.PI))).map((a) => a.k);
  // Some maps say which start goes with the first.
  if (home === 0 && map.ally !== undefined) order = [0, map.ally, ...order.filter((k) => k !== 0 && k !== map.ally)];
  const key = (r: Row): number => (r === rows[0] ? -2 : r.who === CLOSED ? 99 : r.team === rows[0]!.team && r.team !== NO_TEAM ? -1 : r.team === NO_TEAM ? 50 : r.team);
  [...rows].sort((a, b) => key(a) - key(b)).forEach((r, k) => (r.start = order[k]!));
}

/** Each playing row's side, numbered from 0 (yours) without gaps. */
export function sidesOf(rows: readonly Row[]): number[] {
  const seen = new Map<number, number>();
  let next = 0;
  return rows.map((r) => {
    if (r.team === NO_TEAM) return next++;
    if (!seen.has(r.team)) seen.set(r.team, next++);
    return seen.get(r.team)!;
  });
}

/** Whether a row plays on your side. */
export function isAlly(s: Skirmish, row: number): boolean {
  const team = s.rows[0]!.team;
  return row > 0 && team !== NO_TEAM && s.rows[row]!.team === team;
}

/** Why the match can't start, or ''. */
export function trouble(s: Skirmish): string {
  const rows = playing(s);
  if (rows.length < 2) return 'Add at least one computer player';
  if (new Set(sidesOf(rows)).size < 2) return 'Everybody is on your team: put someone on another one';
  return '';
}

/** The match to start. */
export function matchOf(s: Skirmish): { setup: MatchSetup; factions: number[] } {
  const rows = playing(s);
  return {
    factions: rows.map((r) => r.faction),
    setup: {
      ...defaultSetup(),
      map: s.map,
      levels: rows.map((r) => r.who),
      sides: sidesOf(rows),
      starts: rows.map((r) => r.start),
      colours: rows.map((r) => r.colour),
      capstones: s.capstones ? 1 : 0,
      credits: s.credits,
      speed: SPEEDS[s.speed]!.percent,
      short: s.short ? 1 : 0,
      crates: s.crates ? 1 : 0,
      bridges: s.bridges ? 1 : 0,
      allyBuild: s.allyBuild ? 1 : 0,
      instant: s.instant ? 1 : 0,
    },
  };
}
