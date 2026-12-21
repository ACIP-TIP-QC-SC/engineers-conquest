/** Messages between the screen (main thread) and the game rules (worker). */

export interface StartMessage {
  type: 'start';
  seed: number;
  unitCount: number;
}

export type ToWorker = StartMessage;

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
