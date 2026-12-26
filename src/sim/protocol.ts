/** Messages between the screen (main thread) and the game rules (worker). */
import type { Command } from './commands';
import type { MatchSetup, WorldMode, WorldSave } from './world';

export interface StartMessage {
  type: 'start';
  seed: number;
  unitCount: number;
  /** 'stress' for the Phase 1 test (both teams computer-run), 'play' to command team 0, 'match' for a base-building match. */
  mode: WorldMode;
  /** For 'match': the player's faction, then the computers'. */
  factions?: number[];
  /** For 'match': a base match or a Battle lab fight, the map and the computer side (default: a base match on Map 1). */
  setup?: MatchSetup;
  /** Makes one update and then pauses, for a match behind a loading screen. */
  once?: boolean;
}

/** Player orders, applied at the start of the next rules update. */
export interface CommandMessage {
  type: 'command';
  command: Command;
}

/** Stops or restarts the rules clock (pause menu). */
export interface PauseMessage {
  type: 'pause';
  paused: boolean;
}

/** Asks for the whole match state (autosave). The worker answers with a SavedMessage. */
export interface SaveRequest {
  type: 'save';
  /** Why, passed back with the answer ('autosave', 'leaving'). */
  reason: string;
}

/** Carries on a saved match. The worker answers with a LoadedMessage, then snapshots. */
export interface LoadMessage {
  type: 'load';
  save: WorldSave;
  /** Starts paused (a menu is open). */
  paused: boolean;
  /** Makes one update and then pauses, for a match behind a loading screen. */
  once?: boolean;
}

export type ToWorker = StartMessage | CommandMessage | PauseMessage | SaveRequest | LoadMessage;

export interface SnapshotMessage {
  type: 'snapshot';
  /** Counts runs, so a snapshot from before a restart can be ignored. */
  run: number;
  tick: number;
  unitCount: number;
  /** UNIT_STRIDE whole numbers per unit (see world.ts). */
  units: Int32Array;
  /** EVENT_STRIDE whole numbers per event since the last snapshot. */
  events: Int32Array;
  /** How long the last rules update took, in milliseconds (measured outside the rules). */
  stepMs: number;
  checksum: number;
  shells: number;
  /** Match mode: BUILDING_STRIDE values per building, PLAYER_STRIDE per player, FIELD_STRIDE per field (see base.ts). */
  buildings?: Int32Array;
  players?: Int32Array;
  fields?: Int32Array;
  /** Match mode with fog of war, whenever sight was worked out anew: a FOG_ value (fog.ts) per tile. */
  fog?: Uint8Array;
  /** Match mode: -1 while the match goes on, then the winning side, or 2 for a draw. */
  winner?: number;
  /** Match mode, while any gas is in sight: GAS_STRIDE values a tile (world.ts). */
  gas?: Int32Array;
  /** Match mode, while any wreck is in sight: WRECK_STRIDE values a wreck (world.ts). */
  wrecks?: Int32Array;
  /** Match mode, while any Capstone strike is under way: STRIKE_STRIDE values a strike (strikes.ts). */
  strikes?: Int32Array;
  /** Match with crates: CRATE_SHOWN values for each crate the player knows of (crates.ts). */
  crates?: Int32Array;
  /** Match whose bridges can be destroyed: the health left of each, 0 for one that fell (bridges.ts). */
  bridges?: Int32Array;
}

export interface SavedMessage {
  type: 'saved';
  run: number;
  reason: string;
  save: WorldSave;
}

/** The reload check: the loaded match's checksum against the one stored when it was saved. */
export interface LoadedMessage {
  type: 'loaded';
  run: number;
  ok: boolean;
  tick: number;
  checksum: number;
  expected: number;
  /** Why it could not load, when it could not. */
  error?: string;
}

/** The rules hit an error in the middle of a match, which can't go on. */
export interface FailedMessage {
  type: 'failed';
  run: number;
  tick: number;
  error: string;
}

export type FromWorker = SnapshotMessage | SavedMessage | LoadedMessage | FailedMessage;

/** Asks the repeat-check worker to play the same seed twice. */
export interface VerifyRequest {
  seed: number;
  unitCount: number;
  ticks: number;
}

export interface VerifyResult {
  checksums: [number, number];
  ticks: number;
  ms: number;
}

/** Rules update rate. The screen draws at 60 fps and smooths between updates. */
export const TICKS_PER_SECOND = 15;
export const TICK_MS = 1000 / TICKS_PER_SECOND;

/** How long an update lasts in a match with this setup: its speed option makes the clock go slower or faster. */
export function tickMs(setup?: Pick<MatchSetup, 'speed'>): number {
  return (TICK_MS * 100) / (setup?.speed ?? 100);
}
