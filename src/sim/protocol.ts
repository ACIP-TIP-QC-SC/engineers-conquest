/** Messages between the screen (main thread) and the game rules (worker). */

export interface StartMessage {
  type: 'start';
  seed: number;
  unitCount: number;
}

export interface SetUnitCountMessage {
  type: 'set-unit-count';
  unitCount: number;
}

export type ToWorker = StartMessage | SetUnitCountMessage;

export interface SnapshotMessage {
  type: 'snapshot';
  tick: number;
  /** x, y pairs in tiles (floats, for drawing only). */
  positions: Float32Array;
  /** Heading in radians, one per unit. */
  headings: Float32Array;
  /** How long the last rules update took, in milliseconds. */
  stepMs: number;
  checksum: number;
}

export type FromWorker = SnapshotMessage;

/** Rules update rate. The screen draws at 60 fps and smooths between updates. */
export const TICKS_PER_SECOND = 15;
export const TICK_MS = 1000 / TICKS_PER_SECOND;
