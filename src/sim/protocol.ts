/** Messages between the screen (main thread) and the game rules (worker). */
import type { Command } from './commands';
import type { WorldMode } from './world';

export interface StartMessage {
  type: 'start';
  seed: number;
  unitCount: number;
  /** 'stress' for the Phase 1 test (both teams computer-run), 'play' to command team 0, 'match' for a base-building match. */
  mode: WorldMode;
  /** For 'match': the player's faction, then the opponent's. */
  factions?: [number, number];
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

export type ToWorker = StartMessage | CommandMessage | PauseMessage;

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
}

export type FromWorker = SnapshotMessage;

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
