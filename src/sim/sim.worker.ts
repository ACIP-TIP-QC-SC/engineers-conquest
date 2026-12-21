/// <reference lib="webworker" />
import { EVENT_STRIDE, UNIT_STRIDE, World } from './world';
import { TICK_MS } from './protocol';
import type { FromWorker, ToWorker } from './protocol';

/**
 * Runs the game rules in a background thread at a fixed 15 updates a second,
 * so a large battle can never freeze touch input or drawing. This file only
 * drives the clock and messages; it may time the rules but never feeds the
 * clock into them.
 */

declare const self: DedicatedWorkerGlobalScope;

let world: World | null = null;
let run = 0;
let timer: ReturnType<typeof setInterval> | null = null;

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === 'start') {
    world = new World(msg.seed, msg.unitCount);
    run++;
    if (timer !== null) clearInterval(timer);
    timer = setInterval(tick, TICK_MS);
  }
};

function tick(): void {
  if (!world) return;
  const started = performance.now();
  world.step();
  const stepMs = performance.now() - started;

  const units = new Int32Array(world.unitCount * UNIT_STRIDE);
  world.writeUnits(units);
  const events = world.events.slice(0, world.eventCount * EVENT_STRIDE);
  const message: FromWorker = {
    type: 'snapshot',
    run,
    tick: world.tick,
    unitCount: world.unitCount,
    units,
    events,
    stepMs,
    checksum: world.checksum(),
    shells: world.shellsInFlight,
  };
  // Transfer the buffers instead of copying them.
  self.postMessage(message, [units.buffer, events.buffer]);
}
