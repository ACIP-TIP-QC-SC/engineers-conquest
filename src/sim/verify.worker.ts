/// <reference lib="webworker" />
import { World } from './world';
import type { VerifyRequest, VerifyResult } from './protocol';

/**
 * Repeat check: plays the same seed twice from scratch, in its own thread so
 * the running game is not slowed, and reports both final checksums.
 */

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<VerifyRequest>) => {
  const { seed, unitCount, ticks } = event.data;
  const started = performance.now();
  const sums: number[] = [];
  for (let pass = 0; pass < 2; pass++) {
    const world = new World(seed, unitCount);
    for (let t = 0; t < ticks; t++) world.step();
    sums.push(world.checksum());
  }
  const result: VerifyResult = { checksums: [sums[0]!, sums[1]!], ticks, ms: performance.now() - started };
  self.postMessage(result);
};
