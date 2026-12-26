/// <reference lib="webworker" />
import { PLAYER_TEAM, EVENT_STRIDE, UNIT_STRIDE, World, defaultSetup, matchConfig } from './world';
import { CONFIG } from './config';
import { COMBAT, MAPS, unitCapOf } from './catalog';
import { tickMs } from './protocol';
import { writeStrikes } from './strikes';
import { writeCrates } from './crates';
import type { FromWorker, ToWorker } from './protocol';
import type { Command } from './commands';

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
let paused = false;
/** Whether the screen still needs the fog map of a game that just started. */
let freshFog = true;
/** The rules hit an error: the match stands still, and must not be saved over the last good save. */
let failed = false;
/** Stop after the next update: a loading screen covers the match. */
let once = false;
/** Orders waiting for the next update; the world logs each with its update number. */
let pending: Command[] = [];

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'start':
      if (msg.mode === 'match') {
        const setup = msg.setup ?? defaultSetup();
        const map = MAPS[setup.map] ?? MAPS[0]!;
        const config = matchConfig(CONFIG, map);
        const factions = msg.factions ?? [0, 1];
        world = new World(msg.seed, unitCapOf(map, setup.kind === 'lab' ? undefined : factions.length), 'match', config, factions, setup);
      } else {
        world = new World(msg.seed, msg.unitCount, msg.mode);
      }
      run++;
      freshFog = true;
      pending = [];
      failed = false;
      paused = false;
      once = msg.once ?? false;
      if (timer !== null) clearInterval(timer);
      timer = setInterval(tick, tickMs(world.setup));
      break;
    case 'command':
      pending.push(msg.command);
      break;
    case 'save': {
      if (!world || failed) break;
      // Orders not applied yet go in first, so nothing the player did is lost.
      for (const cmd of pending) world.applyCommand(cmd);
      pending = [];
      const reply: FromWorker = { type: 'saved', run, reason: msg.reason, save: world.saveState() };
      self.postMessage(reply);
      break;
    }
    case 'load': {
      run++;
      freshFog = true;
      pending = [];
      failed = false;
      let reply: FromWorker;
      try {
        world = World.fromSave(msg.save);
        const checksum = world.checksum();
        reply = { type: 'loaded', run, ok: checksum === msg.save.checksum, tick: world.tick, checksum, expected: msg.save.checksum };
      } catch (e) {
        reply = { type: 'loaded', run, ok: false, tick: 0, checksum: 0, expected: msg.save.checksum ?? 0, error: String(e) };
      }
      self.postMessage(reply);
      if (reply.error) break;
      paused = msg.paused;
      once = msg.once ?? false;
      if (timer !== null) clearInterval(timer);
      timer = setInterval(tick, tickMs(msg.save.setup));
      break;
    }
    case 'pause':
      paused = msg.paused;
      break;
  }
};

function tick(): void {
  if (!world || paused || failed) return;
  const started = performance.now();
  try {
    for (const cmd of pending) world.applyCommand(cmd);
    pending = [];
    world.step();
  } catch (e) {
    // Say so, or the match would look as if the units ignore every order.
    failed = true;
    const reply: FromWorker = { type: 'failed', run, tick: world.tick, error: String(e) };
    self.postMessage(reply);
    return;
  }
  const stepMs = performance.now() - started;
  if (once) paused = true;
  once = false;

  const units = new Int32Array(world.unitCount * UNIT_STRIDE);
  // In a match the screen gets only what the player's side can see.
  world.writeUnits(units, world.base ? PLAYER_TEAM : -1);
  const events = world.base ? world.eventsFor(PLAYER_TEAM) : world.events.slice(0, world.eventCount * EVENT_STRIDE);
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
  const transfer: Transferable[] = [units.buffer, events.buffer];
  if (world.base) {
    message.buildings = world.base.writeBuildings(PLAYER_TEAM);
    message.players = world.base.writePlayers();
    message.fields = world.base.writeFields();
    message.winner = world.base.winner;
    const gas = world.writeGas(PLAYER_TEAM);
    if (gas.length > 0) {
      message.gas = gas;
      transfer.push(gas.buffer);
    }
    const wrecks = world.writeWrecks(PLAYER_TEAM);
    if (wrecks.length > 0) {
      message.wrecks = wrecks;
      transfer.push(wrecks.buffer);
    }
    const strikes = writeStrikes(world.base);
    if (strikes.length > 0) {
      message.strikes = strikes;
      transfer.push(strikes.buffer);
    }
    if (world.base.setup.crates) {
      message.crates = writeCrates(world.base, PLAYER_TEAM);
      transfer.push(message.crates.buffer);
    }
    if (world.base.bridgeHp.length > 0) message.bridges = Int32Array.from(world.base.bridgeHp);
    transfer.push(message.buildings.buffer, message.players.buffer, message.fields.buffer);
    // The update just made was number tick - 1.
    if (world.fogOn && (freshFog || (world.tick - 1) % COMBAT.fog.everyTicks === 0)) {
      message.fog = world.writeFog(PLAYER_TEAM);
      transfer.push(message.fog.buffer);
      freshFog = false;
    }
  }
  // Transfer the buffers instead of copying them.
  self.postMessage(message, transfer);
}
