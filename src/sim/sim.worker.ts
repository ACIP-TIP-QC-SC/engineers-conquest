/// <reference lib="webworker" />
import { World } from './world';
import { TICK_MS } from './protocol';
import type { FromWorker, ToWorker } from './protocol';

/**
 * Runs the game rules in a background thread at a fixed 15 updates a second,
 * so a large battle can never freeze touch input or drawing.
 */

declare const self: DedicatedWorkerGlobalScope;

let world: World | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'start':
      world = new World(msg.seed, msg.unitCount);
      if (timer !== null) clearInterval(timer);
      timer = setInterval(tick, TICK_MS);
      break;
    case 'set-unit-count':
      world?.setUnitCount(msg.unitCount);
      break;
  }
};

function tick(): void {
  if (!world) return;
  const started = performance.now();
  world.step();
  const stepMs = performance.now() - started;

  const positions = new Float32Array(world.unitCount * 2);
  const headings = new Float32Array(world.unitCount);
  world.writePositions(positions);
  world.writeHeadings(headings);
  const message: FromWorker = {
    type: 'snapshot',
    tick: world.tick,
    positions,
    headings,
    stepMs,
    checksum: world.checksum(),
  };
  // Transfer the buffers instead of copying them.
  self.postMessage(message, [positions.buffer, headings.buffer]);
}
