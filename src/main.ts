import { CRATES, CRATE_SHOWN, EV_CRATE_OPENED } from './sim/crates';
import { EV_BRIDGE } from './sim/bridges';
import { EV_STRIKE, STRIKE_CHARGING, STRIKE_HIT, STRIKE_LAUNCHED, STRIKE_READY, STRIKE_STRIDE, strikeCorner } from './sim/strikes';
import './style.css';
import { BattleScene, MAX_UNITS, buildingHeight } from './render/scene';
import { Controls, GROUP_COUNT, type ControlsHost, type Spot } from './ui/controls';
import { ECONOMY, BUILDINGS, COMBAT, FACTIONS, FACTION_CHEMICAL, FACTION_ELECTRICAL, FACTION_MECHANICAL, MAPS, MAP_CANYON, MAP_OPEN, UNITS, WEAPONS, canGarrison, fullHp, labCapOf, placesFor, sidesOn, type MapDef } from './sim/catalog';
import { CMD_CANCEL_REPAIR, CMD_DEQUEUE, CMD_MOVE, CMD_PAUSE, CMD_QUEUE, CMD_REPAIR, CMD_RESEARCH, CMD_SELL, MOVE_ATTACK, ORDER_ENTER, ORDER_MEND, type Command } from './sim/commands';
import { Minimap } from './ui/minimap';
import { LoadingScreen } from './ui/loading-screen';
import { MenuPicture } from './ui/menu-pictures';
import { playerLooks, shortName, type PlayerLook } from './ui/players';
import { closeDropdown } from './ui/dropdown';
import { setupScreen } from './ui/setup-screen';
import { fromOldMenu, matchMaps, matchOf, readSkirmish, type OldMenu, type Skirmish } from './ui/skirmish';
import {
  BS_HP,
  BS_INSIDE,
  BS_OWNER,
  BS_PROGRESS,
  BS_WORKING,
  BS_QUEUE,
  BS_QUEUE_LEN,
  BS_QUEUE_PROGRESS,
  BS_RALLY_X,
  BS_RESEARCH,
  BS_RESEARCH_PROGRESS,
  BS_RALLY_Y,
  BS_STATE,
  BS_TX,
  BS_TY,
  BS_TYPE,
  BUILDING_STRIDE,
  EV_BUILDING_HIT,
  EV_BUILDING_LOST,
  EV_HQ_LOST,
  EV_PLAYER_OUT,
  EV_RESEARCHED,
  EV_BUILT,
  EV_OCCUPIED,
  PS_BKILLED,
  PS_BLOST,
  PS_BUILT,
  PS_KILLED,
  PS_LOST,
  PS_OUT,
  WINNER_DRAW,
  WINNER_NONE,
  EV_REFUSED,
  EV_SOLD,
  EV_UNIT_READY,
  QUEUE_GROUPS,
  FIELD_STRIDE,
  PLAYER_STRIDE,
  PS_BACKUP,
  PS_SURGE,
  PS_STRIKE,
  PS_SURGE_COOL,
  PS_UPGRADES,
  isVehicle,
  drawnInLines,
  gridSurplus,
} from './sim/base';
import {
  B_DONE,
  B_GONE,
  B_RISING,
  PLACE_LOCKED,
  PLACE_MESSAGES,
  PLACE_OK,
  canPlace,
  lockReason,
  unitNeeds,
  type PlaceWorld,
  type PlacedBuilding,
} from './sim/placement';
import { GestureRecognizer, type GestureEvent } from './ui/gestures/recognizer';
import { WATER } from './sim/terrain';
import { paintGround } from './render/landscape';
import { Ease } from './render/ease';
import { setIcon } from './ui/icons';
import { Around } from './audio/battle';
import { Sound, type Surround } from './audio/sound';
import { LINES, SPEAKER_NAMES, Speech, type BaseEvent, type Speaker, type UnitEvent } from './audio/voices';
import { CONFIG } from './sim/config';
import { LEVELS } from './sim/computer';
import {
  EV_ATTACKED,
  EV_DESTROYED,
  EV_FIRED,
  EVENT_STRIDE,
  FLAG_ALIVE,
  FLAG_OWNER_MASK,
  FLAG_OWNER_SHIFT,
  FLAG_TEAM,
  FLAG_TYPE_SHIFT,
  STATE_DUG,
  STATE_INSIDE,
  EV_BURROW,
  STATE_LOAD,
  STATE_LOAD_SHIFT,
  STATE_VEHICLES_SHIFT,
  STATE_PLATED,
  STATE_RANK,
  U_COOL,
  U_FLAGS,
  U_HP,
  U_STATE,
  U_AIMS_AT,
  U_ORDER,
  U_X,
  U_Y,
  UNIT_STRIDE,
  SAVE_FORMAT,
  defaultSetup,
  type MatchSetup,
  type WorldMode,
  type WorldSave,
} from './sim/world';
import { Hud } from './ui/hud';
import { enableOffline } from './ui/offline';
import { FightSpeed, PerfMonitor } from './ui/perf';
import { StressRun, clock, formatReport, judge } from './ui/stress-run';
import type { RunRecord } from './ui/stress-run';
import { FOG_CLEAR } from './sim/fog';
import { TICK_MS, tickMs } from './sim/protocol';
import type { FromWorker, ToWorker, VerifyRequest, VerifyResult } from './sim/protocol';

/**
 * Phase 4: a base-building match on Map 1 against an opponent that attacks, and
 * the Battle lab (two armies, no bases). The Phase 2 tank battle (play mode,
 * also ?mode=play) and the Phase 1 stress test are in the menus.
 */

const SEED = 20261221;
const REPEAT_TICKS = 900; // one minute of play
const SETTINGS_KEY = 'ec-settings';
const SUB = 1024;
/** How near a tap must land to a tank's centre to pick it, in screen points. */
const PICK_RADIUS = 28;
/** Hold a group number this long to save the selection there. */
const GROUP_HOLD_MS = 500;
const GROUP_DOUBLE_MS = 300;

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;
const canvas = $<HTMLCanvasElement>('#game');
const toastEl = $('#toast');
const runBtn = $<HTMLButtonElement>('#run-btn');
const repeatBtn = $<HTMLButtonElement>('#repeat-btn');
const lastBtn = $<HTMLButtonElement>('#last-btn');
const resultsEl = $('#results');
const resultsTitle = $('#results-title');
const resultsText = $('#results-text');

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// ---- settings ------------------------------------------------------------

interface Settings {
  units: number;
  scale: number;
  shadows: boolean;
  /** Units with all their small parts; off for slower devices. */
  detail: boolean;
  /** Battery saver: draw every other frame. */
  fps30: boolean;
  /** How loud, in percent. */
  music: number;
  effects: number;
  voices: number;
  /** Show what is said as text. */
  captions: boolean;
  /** Set since 0.31.0: before it, the volumes were four steps (0 to 3). */
  percent: boolean;
  /** Show the measurement panel during play. */
  hud: boolean;
  commands: boolean;
  groups: boolean;
  /** Your faction, for the colours and the music. */
  faction: number;
  /** What the skirmish screen last had. */
  skirmish?: Skirmish;
}

const params = new URLSearchParams(location.search);
/** `?quick` opens straight on a match, without menu or loading screens: browser tests start with it. */
const quick = params.has('quick') || params.has('mode');
const BUSES = ['music', 'effects', 'voices'] as const;
const settings: Settings = {
  units: 300,
  scale: 2,
  shadows: true,
  detail: true,
  fps30: false,
  music: 60,
  effects: 60,
  voices: 60,
  captions: true,
  percent: true,
  hud: false,
  commands: true,
  groups: false,
  faction: 0,
};
try {
  const kept = JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
  if (!kept.percent) for (const bus of BUSES) if (kept[bus] !== undefined) kept[bus] = [0, 30, 60, 100][kept[bus]] ?? 60;
  Object.assign(settings, kept, { percent: true });
} catch {
  // Ignore damaged settings.
}
if (params.has('units')) settings.units = Number(params.get('units')) || 0;
settings.units = Math.max(0, Math.min(MAX_UNITS, Math.round(settings.units)));
settings.scale = settings.scale === 1.5 ? 1.5 : 2;
for (const bus of BUSES) settings[bus] = Number.isFinite(settings[bus]) ? Math.max(0, Math.min(100, Math.round(settings[bus]))) : 60;
const skirmish = settings.skirmish ? readSkirmish(settings.skirmish) : fromOldMenu(settings as OldMenu);
settings.skirmish = skirmish;
for (const old of ['enemy', 'map', 'teams', 'capstones', 'level', 'others'] as const) delete (settings as OldMenu)[old];
settings.faction = skirmish.rows[0]!.faction;

/** Test length in minutes; ?testMinutes=0.2 gives a short run for checking the app. */
const testMinutes = Math.max(0.05, Number(params.get('testMinutes')) || 15);
const testMs = testMinutes * 60_000;
const runLabel = testMinutes === 15 ? 'Start 15-minute test' : `Start ${clock(testMs)} test`;

function saveSettings(): void {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not saved; defaults next time.
  }
}

// ---- screen ----------------------------------------------------------------

/** True when opened from the Home Screen icon rather than a Safari tab (index.html finds out). */
const homeScreen = document.documentElement.classList.contains('home-screen');

/** Viewport and screen sizes, so a report shows whether the game fills the screen. */
function describeScreen(): string {
  const where = homeScreen ? 'Home Screen app' : 'browser tab';
  return (
    `view ${window.innerWidth}x${window.innerHeight}, screen ${screen.width}x${screen.height} ` +
    `at ${window.devicePixelRatio}x, ${where}`
  );
}

// ---- scene and rules worker ---------------------------------------------

const scene = new BattleScene(canvas);
scene.setPixelScale(settings.scale);
scene.setShadows(settings.shadows);
scene.setSimple(!settings.detail);
const hud = new Hud($('#hud'));
const perf = new PerfMonitor();
/** Draws simpler models when the device can't keep up. */
const ease = new Ease();
/** The smallest share of the dots drawn in this match. */
let leastSharp = 1;
const run = new StressRun(storage());

/** Where the battlefield starts on screen: below the black strip under the status bar. */
let viewLeft = 0;
let viewTop = 0;

function fit(): void {
  // Size the drawing to the canvas as laid out, which includes the Home indicator area.
  const rect = canvas.getBoundingClientRect();
  viewLeft = rect.left;
  viewTop = rect.top;
  scene.resize(Math.round(rect.width), Math.round(rect.height));
}
window.addEventListener('resize', fit);
fit();

let prev: Int32Array = new Int32Array(0);
let next: Int32Array = new Int32Array(0);
let unitCount = 0;
let lastSnapshotAt = performance.now();
let runNumber = 0;

const worker = new Worker(new URL('./sim/sim.worker.ts', import.meta.url), { type: 'module' });
worker.onmessage = (event: MessageEvent<FromWorker>) => {
  const msg = event.data;
  if (msg.type === 'loaded') {
    loaded(msg);
    return;
  }
  if (msg.run !== runNumber) return; // from before a restart
  if (msg.type === 'saved') {
    storeSave(msg.save, msg.reason);
    return;
  }
  if (msg.type === 'failed') {
    document.body.dataset.failed = msg.error;
    behind = 0; // No first update will come.
    loadingScreen.then(() =>
      toast(`The match stopped at ${playTime(msg.tick)} because of an error in the game: ${msg.error}. Please report this. Continue in the main menu goes back to the last save.`, 60000),
    );
    return;
  }
  const now = performance.now();
  prev = next;
  next = msg.units;
  unitCount = msg.unitCount;
  lastSnapshotAt = now;
  scene.addEvents(msg.events, now);
  let shots = 0;
  for (let e = 0; e < msg.events.length; e += EVENT_STRIDE) if (msg.events[e] === EV_FIRED) shots++;
  sound.mind.feel(shots, updateMs / 1000);
  scene.setGas(msg.gas ?? null);
  strikesNow = msg.strikes ?? null;
  scene.setStrikes(strikesNow, msg.tick, now);
  scene.setWrecks(msg.wrecks ?? null, msg.tick);
  cratesNow = msg.crates ?? null;
  scene.setCrates(cratesNow, now);
  if (msg.bridges) {
    const before = scene.ground;
    scene.setBridges(msg.bridges, now);
    if (scene.ground && scene.ground !== before) minimap.setMap(scene.ground);
  }
  if (msg.fog) {
    fogBuf = msg.fog;
    scene.setFog(fogBuf);
    minimap.setFog(fogBuf);
  }
  if (msg.buildings && msg.players && msg.fields) {
    buildingBuf = msg.buildings;
    playerBuf = msg.players;
    fieldBuf = msg.fields;
    readBuildings();
    scene.updateBuildings(buildingBuf);
    scene.updateFields(fieldBuf);
    refreshEconomy();
    refreshCapstones();
    controls.refreshPlacement();
    for (let e = 0; e < msg.events.length; e += EVENT_STRIDE) matchEvent(msg.events, e, now);
    if (amOut() && !watching && msg.winner === WINNER_NONE) startWatching(); // a loaded match
    refreshBuildingPanel();
    if (msg.winner !== undefined && msg.winner !== WINNER_NONE) matchOver(msg.winner, msg.tick);
    if (msg.tick % 4 === 0) drawMinimap();
  }
  // Every rules update, so a tank that dies (and later comes back) is never missed.
  controls.prune();
  sendSpeedTest();
  refreshAbility();
  for (let e = 0; e < msg.events.length; e += EVENT_STRIDE) {
    if (msg.events[e] === EV_ATTACKED) {
      controls.attacked({ x: msg.events[e + 2]!, y: msg.events[e + 3]! }, now);
      const type = typeOf(msg.events[e + 1]!);
      if (UNITS[type]?.role === 'harvester') news('harvester');
      else talk('hit', type);
    } else if (msg.events[e] === EV_DESTROYED && mode === 'match' && msg.events[e + 5] === 0) talk('lost', msg.events[e + 4]!);
  }
  perf.step(msg.stepMs);
  hud.units = mode === 'match' ? liveUnits() : msg.unitCount;
  hud.tick = msg.tick;
  hud.checksum = msg.checksum;
  hud.shells = msg.shells;
  document.body.dataset.tick = String(msg.tick);
  if (loadingScreen.open && behind === 'waits') {
    behind = 0;
    setPaused(true);
  }
};

let mode: WorldMode = params.get('mode') === 'play' ? 'play' : 'match';
let paused = false;
const loadingScreen = new LoadingScreen(quick);
/** What the loading screen still needs: the first rules update of the match behind it, then pictures drawn of it (how many so far). */
let behind: 'waits' | number = 'waits';

// ---- match state from the latest snapshot ------------------------------------

let buildingBuf: Int32Array = new Int32Array(0);
let playerBuf: Int32Array = new Int32Array(0);
let fieldBuf: Int32Array = new Int32Array(0);
/** The player's fog of war in the latest snapshot that had it: a FOG_ value per tile. Empty without fog. */
let fogBuf: Uint8Array = new Uint8Array(0);
/** The buildings in the latest snapshot, as placement reads them. */
const placed: PlacedBuilding[] = [];
/** The Capstone strikes under way, or null. */
let strikesNow: Int32Array | null = null;
/** The crates the player knows of, or null. */
let cratesNow: Int32Array | null = null;
/** The map in play (the default one in the tank tests, which don't use it). */
let map: MapDef = MAPS[0]!;
let placeWorld: PlaceWorld = placeOn(map);

function placeOn(m: MapDef): PlaceWorld {
  return { width: m.width, height: m.height, noBuild: m.ground.noBuild, buildings: placed, fields: m.fields };
}

/** One value of building `id` from the latest snapshot. */
function bval(id: number, field: number): number {
  return buildingBuf[id * BUILDING_STRIDE + field] ?? 0;
}

/** The player's finished building that trains units. */
function trains(id: number): boolean {
  const b = placed[id];
  return !!b && b.owner === 0 && b.state === B_DONE && BUILDINGS[b.type]!.trains.length > 0;
}

/** The player's building at a tile, or -1. */
function ownBuildingAt(tx: number, ty: number): number {
  return buildingAtTile(tx, ty, (owner) => owner === 0);
}

/** Whether a player is on the other side: not you, nor an ally. */
function isFoe(owner: number): boolean {
  // Tech buildings that nobody holds are no foe's.
  return owner >= 0 && (looks[owner]?.side ?? 1) !== 0;
}

/** Whether your HQ fell while your ally fights on: you watch, and give no orders. */
function amOut(): boolean {
  return mode === 'match' && isOut(0);
}

/** Whether a player's HQ has fallen in a match of four. */
function isOut(player: number): boolean {
  return (playerBuf[player * PLAYER_STRIDE + PS_OUT] ?? 0) === 1;
}

/** The building (standing or a site) of a player that `whose` picks at a tile, or -1. */
function buildingAtTile(tx: number, ty: number, whose: (owner: number) => boolean): number {
  for (let id = 0; id < placed.length; id++) {
    const b = placed[id]!;
    const t = BUILDINGS[b.type]!;
    if (!whose(b.owner) || b.state === B_GONE) continue;
    if (tx >= b.tx && tx < b.tx + t.w && ty >= b.ty && ty < b.ty + t.h) return id;
  }
  return -1;
}

function readBuildings(): void {
  placed.length = 0;
  for (let o = 0; o < buildingBuf.length; o += BUILDING_STRIDE) {
    placed.push({
      type: buildingBuf[o + BS_TYPE]!,
      owner: buildingBuf[o + BS_OWNER]!,
      tx: buildingBuf[o + BS_TX]!,
      ty: buildingBuf[o + BS_TY]!,
      state: buildingBuf[o + BS_STATE]!,
    });
  }
}

/** The player's faction in the running match. */
let matchFaction = settings.faction;
/** The running match's setup: a base match, or a Battle lab fight. */
let setup: MatchSetup = defaultSetup();

/** The set-up of a plain match for `players`, with Moderate computers for all but the first. */
function newMatchSetup(players: number): MatchSetup {
  const levels = Array.from({ length: players }, (_, p) => (p === 0 ? 0 : 2));
  return { ...defaultSetup(), ...(players > 0 ? { levels } : {}) };
}

/** The factions in the running match, the player's first. */
let matchFactions: number[] = [settings.faction, 1];
/** How long one update of the rules lasts in the running match, in ms: its game speed changes it. */
let updateMs = TICK_MS;

/** Updates of the running match as seconds on a clock. */
function seconds(ticks: number): number {
  return Math.ceil((ticks * updateMs) / 1000 - 1e-6);
}

/** Each player's side, colour and name in the running match. */
let looks: PlayerLook[] = playerLooks([0, 1]);
/** True once the victory or defeat screen has been shown for this match. */
let overShown = false;

/** The speed test in the Battle lab: 500 against 500 on a map for four, with gas, lightning and fog. */
const SPEED_TEST_FACTIONS: [number, number] = [FACTION_CHEMICAL, FACTION_ELECTRICAL];
const SPEED_TEST: MatchSetup = {
  kind: 'lab',
  map: MAP_CANYON,
  opponent: 1,
  armies: [
    armyOf({ maskedTrooper: 200, sprayer: 150, acidGrenadier: 100, stimRunner: 50 }),
    armyOf({ voltRifleman: 200, coilgunner: 50, arcRover: 125, stormcoilTank: 125 }),
  ],
  fog: 1,
};
/** Whether the player's army in the speed test has been sent off. */
let speedTestSent = false;
/** How smoothly the fight in the Battle lab ran. */
const fight = new FightSpeed();

function armyOf(counts: Record<string, number>): [number, number][] {
  return Object.entries(counts).map(([id, n]) => [UNITS.findIndex((u) => u.id === id), n]);
}

/** In the speed test both armies attack by themselves, so every test is the same fight. */
function sendSpeedTest(): void {
  if (setup !== SPEED_TEST || speedTestSent) return;
  const units = host.allMine();
  if (units.length === 0) return;
  speedTestSent = true;
  const [x, y] = map.lab![1];
  sendCommand({ kind: CMD_MOVE, units, x: x * SUB, y: y * SUB, mode: MOVE_ATTACK });
}

/** Whether players are told apart by colours rather than by their factions'. */
function byColour(): boolean {
  return looks.length > 2 || setup.colours !== undefined;
}

function isLab(): boolean {
  return mode === 'match' && setup.kind === 'lab';
}

function liveUnits(): number {
  let n = 0;
  for (let o = 0; o < next.length; o += UNIT_STRIDE) if (next[o + U_FLAGS]! & FLAG_ALIVE) n++;
  return n;
}

/** Starts a new game in `newMode`, or with `load`, carries on a saved match. */
function startWorld(newMode: WorldMode = 'match', load?: WorldSave, newSetup?: MatchSetup, factions?: number[]): void {
  runNumber++;
  mode = load ? load.mode : newMode;
  prev = new Int32Array(0);
  next = new Int32Array(0);
  unitCount = 0;
  scene.reset();
  ease.reset(true);
  scene.eased = 0;
  scene.sharp = 1;
  leastSharp = 1;
  controls.reset();
  recognizer.reset();
  hideGestureMarks();
  matchFaction = load ? load.factions[0]! : (factions?.[0] ?? settings.faction);
  document.documentElement.style.setProperty('--accent', uiColour(matchFaction));
  matchFactions = load ? [...load.factions] : (factions ?? [matchFaction, matchFaction === 1 ? 0 : 1]);
  setup = load?.setup ?? newSetup ?? newMatchSetup(mode === 'match' ? 2 : 0);
  looks = playerLooks(setup.sides ?? [0, 1], setup.colours);
  updateMs = tickMs(setup);
  scene.updateMs = updateMs;
  watching = false;
  watchEl.hidden = true;
  overShown = false;
  speedTestSent = false;
  fight.reset();
  overEl.hidden = true;
  lastHitToast = -1e9;
  lowPower = broke = null;
  speech.clear();
  captionEl.classList.remove('show');
  sound.setSong(mode === 'match' ? matchFaction : 0);
  if (load) {
    // The worker answers with the reload check, then carries on from the saved update.
    loading = true;
    const paused = covered();
    worker.postMessage({ type: 'load', save: load, paused, once: loadingScreen.open } satisfies ToWorker);
  } else {
    const start: ToWorker = { type: 'start', seed: newMode === 'match' && setup.crates ? Math.floor(Math.random() * 0x7fffffff) : SEED, unitCount: settings.units, mode, factions: matchFactions, setup, once: loadingScreen.open };
    worker.postMessage(start);
  }
  lastAutosave = performance.now();
  saveAllowed = true;
  buildingBuf = new Int32Array(0);
  playerBuf = new Int32Array(0);
  fieldBuf = new Int32Array(0);
  fogBuf = new Uint8Array(0);
  scene.setFog(null);
  minimap.setFog(null);
  placed.length = 0;
  map = MAPS[setup.map] ?? MAPS[0]!;
  placeWorld = { ...placeOn(map), capstones: setup.capstones ?? 1, instant: setup.instant ?? 1, allies: setup.allyBuild ? setup.sides : undefined };
  scene.setMap(mode === 'match' ? map : null);
  // With two players whose colours nobody chose, units wear their faction's.
  scene.setFactions(mode === 'match' ? matchFactions : null, byColour() ? looks.map((l) => l.colour) : [], looks.map((l) => l.side !== 0));
  buildEl.hidden = true;
  bpanelEl.hidden = true;
  econEl.hidden = mode !== 'match' || isLab();
  minimapEl.hidden = mode !== 'match' || isLab();
  if (mode === 'match') minimap.setMap(map);
  document.body.dataset.lab = String(isLab());
  paused = false;
  document.body.dataset.mode = mode;
  document.body.dataset.paused = 'false';
  if (setup === SPEED_TEST && isLab()) {
    // Where the armies meet, from as far as the Wide view.
    look((map.lab![0][0] + map.lab![1][0]) / 2, (map.lab![0][1] + map.lab![1][1]) / 2, scene.rig.options.distances.wide);
  } else if (isLab()) {
    look(homeSpot().x / SUB, homeSpot().y / SUB, scene.rig.options.distances.normal);
  } else if (mode === 'match') {
    // Close in, looking a little toward the middle of the map from the HQ.
    look(homeSpot().x / SUB + 6, homeSpot().y / SUB - 4, scene.rig.options.distances.close);
  } else if (mode === 'play') {
    scene.rig.jumpTo(homeSpot().x / SUB, homeSpot().y / SUB, scene.rig.options.distances.normal);
  }
  else scene.rig.jumpTo(CONFIG.map.tiles / 2, CONFIG.map.tiles / 2, scene.rig.options.distances.wide);
  if (!load) {
    loadingScreen.then(() => {
      if (mainMenuEl.hidden) news('start');
    });
  }
  // Restarting from the Menu keeps the battle paused until the Menu closes. Behind a loading screen it pauses by itself.
  if (covered() && !loadingScreen.open) setPaused(true);
  refreshPlayUi();
}

/** Whether a menu lies over the battlefield. */
function covered(): boolean {
  return [menuEl, mainMenuEl, setupEl, helpEl].some((el) => !el.hidden);
}

/**
 * Shows a loading screen over a match of yours that is about to start or to go on. Behind it the match makes
 * its first update, so that it can be drawn, and then waits for the screen to go.
 */
function showLoading(faction: number): void {
  loadingScreen.show(faction);
  waitBehindLoading();
}

function waitBehindLoading(): void {
  if (!loadingScreen.open) return;
  behind = 'waits';
  loadingScreen.then(() => setPaused(covered() || overShown));
}

function setPaused(on: boolean): void {
  // The stress test must keep running while its menu is open.
  const want = on && !run.running;
  if (want === paused) return;
  paused = want;
  worker.postMessage({ type: 'pause', paused } satisfies ToWorker);
  document.body.dataset.paused = String(paused);
}

// ---- saving (match mode) -----------------------------------------------------

const SAVE_KEY = 'ec-save';
/** Autosave this often while a match runs (milliseconds of real time). */
const AUTOSAVE_MS = 60_000;
let lastAutosave = performance.now();
/** True from sending a save to the worker until it answers with the reload check. */
let loading = false;
/**
 * False while the app has opened on a saved match and nothing is chosen yet: the
 * new match waiting behind the menu must never overwrite the save.
 */
let saveAllowed = true;

interface StoredSave {
  /** When it was saved (screen clock, for showing only; never in the rules). */
  savedAt: number;
  version: string;
  save: WorldSave;
}

function readSave(): StoredSave | null {
  try {
    const raw = storage()?.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSave;
    return s && s.save && s.save.mode === 'match' && s.save.format === SAVE_FORMAT && (s.save.setup?.kind ?? 'base') === 'base' ? s : null;
  } catch {
    return null;
  }
}

/** Whether there is a saved match that this version can't carry on. */
function outdatedSave(): boolean {
  return !readSave() && (storage()?.getItem(SAVE_KEY) ?? null) !== null;
}

/** Asks the worker for the match state; it answers with a 'saved' message. */
function requestSave(reason: string): void {
  if (mode !== 'match' || isLab() || overShown || loading || run.running || !saveAllowed) return;
  lastAutosave = performance.now();
  worker.postMessage({ type: 'save', reason } satisfies ToWorker);
}

function storeSave(save: WorldSave, reason: string): void {
  if (mode !== 'match') return;
  try {
    const stored: StoredSave = { savedAt: Date.now(), version: __APP_VERSION__, save };
    storage()?.setItem(SAVE_KEY, JSON.stringify(stored));
    document.body.dataset.savedTick = String(save.tick);
    if (reason === 'menu') toast('Match saved');
  } catch {
    toast('Could not save the match: the iPad storage is full');
  }
  refreshContinue();
}

/** Minutes and seconds of play in a match at `tick`. */
function playTime(tick: number, of: MatchSetup = setup): string {
  const s = Math.floor((tick * tickMs(of)) / 1000 + 1e-6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Whether there is a match under way that can be saved. */
function canSave(): boolean {
  return mode === 'match' && !isLab() && !overShown && saveAllowed;
}

/** The lines of the main menu that depend on the match behind it and on the saved one. */
function refreshContinue(): void {
  const s = readSave();
  // The faction of the match under way, or of the saved one, or else all four.
  menuPicture.show(canSave() ? matchFaction : (s?.save.factions[0] ?? null));
  $('#mm-save').hidden = !canSave();
  $('#mm-continue').hidden = !s;
  // In a match, its own save is a way back and not a way on.
  $('#mm-continue-name').textContent = canSave() ? 'Load save' : 'Continue';
  // One main button: with nothing to go back to, it is Skirmish.
  $('#mm-skirmish').classList.toggle('primary', !s && $('#mm-resume').hidden === true);
  if (s) $('#mm-saved').textContent = `${shortName(s.save.factions[0]!)}, ${playTime(s.save.tick, s.save.setup)} played`;
}

function continueMatch(): void {
  const s = readSave();
  if (!s) {
    toast('No saved match');
    return;
  }
  if (run.running) run.end('stopped');
  showLoading(s.save.factions[0]!);
  closeOverlays();
  startWorld('match', s.save);
}

/** The worker's reload check after Continue. */
function loaded(msg: Extract<FromWorker, { type: 'loaded' }>): void {
  loading = false;
  if (msg.error) {
    document.body.dataset.reload = 'error';
    loadingScreen.then(() => toast('This saved match cannot be loaded; starting a new one', 6000));
    startWorld('match');
    return;
  }
  runNumber = msg.run;
  document.body.dataset.reload = msg.ok ? 'pass' : 'fail';
  loadingScreen.then(() =>
    toast(
      msg.ok
        ? `Match loaded at ${playTime(msg.tick)}: reload check passed`
        : `Reload check FAILED: checksum ${msg.checksum}, saved ${msg.expected}. Please report this.`,
      msg.ok ? 3000 : 10000,
    ),
  );
}

setInterval(() => {
  if (!paused && document.visibilityState === 'visible' && performance.now() - lastAutosave >= AUTOSAVE_MS) requestSave('autosave');
}, 5000);
window.addEventListener('pagehide', () => requestSave('leaving'));

// ---- picking and the controls host ------------------------------------------

/** Looks at a spot at once, whatever the height of its ground. */
function look(x: number, z: number, distance?: number): void {
  scene.rig.jumpTo(x, scene.rig.centreFor(z, scene.heightAt(x, z)), distance);
}

const proj = new Float64Array(3);
/** Screen position of unit u as last drawn, or null when off screen or not drawn. */
function unitScreen(u: number): [number, number] | null {
  if (!(scene.drawFlags[u]! & FLAG_ALIVE)) return null;
  scene.rig.project(scene.drawX[u]!, scene.drawY[u]! + 0.5, scene.drawZ[u]!, proj);
  const w = scene.rig.viewWidth;
  const h = scene.rig.viewHeight;
  if (!proj[2] || proj[0]! < 0 || proj[1]! < 0 || proj[0]! > w || proj[1]! > h) return null;
  return [proj[0]!, proj[1]!];
}

function isMine(u: number): boolean {
  const f = scene.drawFlags[u]!;
  return mode !== 'stress' && (f & FLAG_ALIVE) !== 0 && (f & FLAG_TEAM) === 0;
}

function typeOf(u: number): number {
  return (next[u * UNIT_STRIDE + U_FLAGS] ?? 0) >> FLAG_TYPE_SHIFT;
}

/** The STATE_ bits of unit u in the latest snapshot. */
function stateOf(u: number): number {
  return next[u * UNIT_STRIDE + U_STATE] ?? 0;
}

function mineWhere(test: (x: number, y: number) => boolean): number[] {
  const out: number[] = [];
  for (let u = 0; u < scene.unitCount; u++) {
    if (!isMine(u)) continue;
    const p = unitScreen(u);
    if (p && test(p[0], p[1])) out.push(u);
  }
  return out;
}

/** The corner of player p's HQ at the start (tiles). */
function startOf(p: number): readonly [number, number] {
  return map.hq[setup.starts?.[p] ?? p] ?? map.hq[0];
}

function homeSpot(): Spot {
  if (isLab()) {
    // Where the player's army starts: where the map says, or from the middle toward the player's HQ corner.
    if (map.lab) return { x: map.lab[0][0] * SUB, y: map.lab[0][1] * SUB };
    const midX = map.width / 2;
    const midY = map.height / 2;
    const [hx, hy] = map.hq[0];
    const len = Math.hypot(hx - midX, hy - midY) || 1;
    const gap = COMBAT.lab.startGapTiles / 2;
    return { x: Math.round((midX + ((hx - midX) * gap) / len) * SUB), y: Math.round((midY + ((hy - midY) * gap) / len) * SUB) };
  }
  if (mode === 'match') {
    const [hx, hy] = startOf(0);
    return { x: (hx + 2) * SUB, y: (hy + 2) * SUB };
  }
  const [x, y, w, h] = CONFIG.map.spawns[0];
  return { x: (x + w / 2) * SUB, y: (y + h / 2) * SUB };
}

const sound = new Sound();
sound.setVolumes(settings);
sound.setSong(settings.faction);
scene.hear = (name, x, z, loud, delay) => sound.playAt(name, x, z, loud, delay);
const captionEl = $('#caption');
let captionTimer: ReturnType<typeof setTimeout> | undefined;
const speech = new Speech((line) => {
  const seconds = sound.say(line);
  if (settings.captions) {
    const who = document.createElement('b');
    who.textContent = SPEAKER_NAMES[line.who];
    captionEl.replaceChildren(who, ` ${line.text}`);
    captionEl.classList.add('show');
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => captionEl.classList.remove('show'), seconds * 1000 + 700);
  }
  return seconds;
});

/** The base says something. Only in a real match: the lab and the tests have no base. */
function news(event: BaseEvent): void {
  if (mode === 'match' && !isLab()) speech.news(event, performance.now() / 1000);
}

/** One of the player's crews says something, in the voice of its faction. */
function talk(event: UnitEvent, type: number): void {
  const faction = FACTIONS[UNITS[type]?.faction ?? -1];
  if (faction && mode !== 'stress') speech.talk(faction.id as Speaker, event, performance.now() / 1000);
}

/** Taps and orders: the tone, and an answer from the units selected. */
function answer(kind: 'select' | 'order' | 'attack' | 'cancel' | 'group'): void {
  sound.play(kind === 'attack' ? 'order' : kind);
  const first = controls.selection[0];
  if (first !== undefined && (kind === 'select' || kind === 'order' || kind === 'attack')) talk(kind, typeOf(first));
}

/** How often the sounds around the view are looked at, in ms. */
const HEAR_MS = 200;
let lastHeard = 0;
/** A bird sings about this often, in seconds, by the look of the map; and which. */
const BIRDS: Partial<Record<string, ['bird' | 'gull', number]>> = { pine: ['bird', 4], city: ['gull', 14], canyon: ['bird', 18], desert: ['bird', 22] };
const WINDS: Partial<Record<string, number>> = { snow: 0.5, canyon: 0.4, desert: 0.34, pine: 0.26, city: 0.2 };

/** What is heard around the view: engines, fires, wind, water, birds and builders. */
function listen(now: number): void {
  speech.update(now / 1000);
  if (now - lastHeard < HEAR_MS) return;
  const passed = Math.min(1000, now - lastHeard) / 1000;
  lastHeard = now;
  const { focusX: x, focusZ: z, distance: far } = scene.rig;
  sound.ear = { x, z, far };
  if (paused || !sound.awake) {
    sound.surround({});
    return;
  }
  const near = new Around(sound.ear);
  scene.noises(near);
  const look = mode === 'match' ? map.shapes.look : 'snow';
  near.add('wind', x, z, WINDS[look] ?? 0.3);
  if (mode === 'match') {
    for (let dz = -12; dz <= 12; dz += 6) {
      for (let dx = -18; dx <= 18; dx += 6) {
        const [tx, tz] = [Math.floor(x + dx), Math.floor(z + dz)];
        if (tx >= 0 && tz >= 0 && tx < map.width && tz < map.height && map.ground.kind[tz * map.width + tx] === WATER) near.add('water', tx, tz, 0.16);
      }
    }
    const [song, every] = BIRDS[look] ?? ['bird', 0];
    if (every && sound.mind.mood === 0 && Math.random() < passed / every) sound.playAt(song, x + (Math.random() - 0.5) * 30, z - Math.random() * 14, 0.5);
    for (const [sx, sz] of scene.sites()) if (Math.random() < passed * 1.6) sound.playAt(Math.random() < 0.65 ? 'clank' : 'weld', sx, sz, 0.55);
  }
  sound.surround(near.result() as Surround);
}

const host: ControlsHost = {
  pick(sx, sy) {
    let best = -1;
    let bestD = PICK_RADIUS;
    for (let u = 0; u < scene.unitCount; u++) {
      const p = unitScreen(u);
      if (!p) continue;
      const d = Math.hypot(p[0] - sx, p[1] - sy);
      if (d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  },
  ground(sx, sy) {
    const g = scene.pick(sx, sy);
    if (!g) return null;
    const { width, height } = scene.rig.options;
    return {
      x: Math.max(0, Math.min(width * SUB - 1, Math.round(g.x * SUB))),
      y: Math.max(0, Math.min(height * SUB - 1, Math.round(g.z * SUB))),
    };
  },
  isMine,
  isAlly: (u) => mode === 'match' && !isMine(u) && !isFoe(((scene.drawFlags[u] ?? 0) >> FLAG_OWNER_SHIFT) & FLAG_OWNER_MASK),
  // From the latest rules update rather than the drawing, which can skip frames.
  // Soldiers inside a building can't be given orders, so they leave the selection too.
  isAlive: (u) => ((next[u * UNIT_STRIDE + U_FLAGS] ?? 0) & FLAG_ALIVE) !== 0 && !(stateOf(u) & STATE_INSIDE),
  typeOf,
  mineInRect: (x0, y0, x1, y1) =>
    mineWhere((x, y) => x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)),
  mineOnScreen: () => mineWhere(() => true),
  allMine() {
    const out: number[] = [];
    for (let u = 0; u < scene.unitCount; u++) if (isMine(u)) out.push(u);
    return out;
  },
  unitSpot: (u) => ({ x: next[u * UNIT_STRIDE + U_X] ?? 0, y: next[u * UNIT_STRIDE + U_Y] ?? 0 }),
  home: homeSpot,
  lookAt: (s) => scene.rig.glideTo(s.x / SUB, scene.rig.centreFor(s.y / SUB, scene.heightAt(s.x / SUB, s.y / SUB))),
  send: (command) => sendCommand(command),
  marker: (s, kind) => scene.addMarker(s.x / SUB, s.y / SUB, kind, performance.now()),
  say: (text) => toast(text),
  sound: answer,
  roleOf: (u) => UNITS[typeOf(u)]?.role ?? 'tank',
  canPlace: (type, tx, ty) => canPlace(placeWorld, 0, matchFaction, type, tx, ty),
  showGhost: (g) => scene.setGhost(g),
  buildingAt: (spot) => ownBuildingAt(Math.floor(spot.x / SUB), Math.floor(spot.y / SUB)),
  enemyBuildingAt(spot) {
    const id = buildingAtTile(Math.floor(spot.x / SUB), Math.floor(spot.y / SUB), isFoe);
    return id >= 0 && BUILDINGS[placed[id]!.type]!.role === 'wall' ? -1 : id;
  },
  enemyWallAt(spot) {
    const id = buildingAtTile(Math.floor(spot.x / SUB), Math.floor(spot.y / SUB), isFoe);
    return id >= 0 && BUILDINGS[placed[id]!.type]!.role === 'wall';
  },
  trains,
  repairs: (id) => placed[id]?.state === B_DONE && BUILDINGS[placed[id]!.type]!.role === 'repair',
  vehicle: (u) => isVehicle(typeOf(u)),
  abilityOf: (u) => (mode === 'match' ? (UNITS[typeOf(u)]?.ability ?? '') : ''),
  abilityWait(u) {
    const t = UNITS[typeOf(u)]!;
    const hp = next[u * UNIT_STRIDE + U_HP] ?? 0;
    if (t.ability === 'overdrive' && hp <= Math.trunc((fullHp(t.index, stateOf(u) & STATE_RANK, (stateOf(u) & STATE_PLATED) !== 0) * COMBAT.overdrive.hpCostPercent) / 100)) return -1;
    if (t.ability === 'charge' && !enemyBuildingNear(u)) return -1;
    return next[u * UNIT_STRIDE + U_COOL] ?? 0;
  },
  dugIn: (u) => (stateOf(u) & STATE_DUG) !== 0,
  garrison(id) {
    const b = placed[id];
    const room = b && b.owner === 0 && b.state === B_DONE ? BUILDINGS[b.type]!.garrison : 0;
    return room > 0 ? { inside: bval(id, BS_INSIDE), room } : null;
  },
  surgeWait(id) {
    const b = placed[id];
    return b && b.owner === 0 && b.state === B_DONE && BUILDINGS[b.type]!.role === 'bank' ? (playerBuf[PS_SURGE_COOL] ?? 0) : null;
  },
  strikeWait(id) {
    const b = placed[id];
    return b && b.owner === 0 && b.state === B_DONE && BUILDINGS[b.type]!.strike ? strikeTime(0) : null;
  },
  aimStrike,
  strikeCorner: (type, spot) => strikeCorner(BUILDINGS[type]!.strike!, spot.x, spot.y, map.width, map.height),
  soldier: (u) => canGarrison(typeOf(u)),
  engineer: (u) => UNITS[typeOf(u)]?.engineer === 1,
  techAt(spot) {
    const id = buildingAtTile(Math.floor(spot.x / SUB), Math.floor(spot.y / SUB), () => true);
    const t = BUILDINGS[placed[id]?.type ?? -1];
    if (t?.role !== 'tech') return null;
    const { owner } = placed[id]!;
    return { id, held: owner === 0 ? 'mine' : owner < 0 ? 'nobody' : isFoe(owner) ? 'foe' : 'friend', name: t.name, use: techUse(t) };
  },
  damagedAt(spot) {
    const id = buildingAtTile(Math.floor(spot.x / SUB), Math.floor(spot.y / SUB), (owner) => owner >= 0 && !isFoe(owner));
    const b = placed[id];
    return b && b.state === B_DONE && bval(id, BS_HP) < BUILDINGS[b.type]!.hp ? id : -1;
  },
  carrier(u) {
    const room = mode === 'match' ? (UNITS[typeOf(u)]?.carries ?? 0) : 0;
    if (room === 0) return null;
    const vehicles = stateOf(u) >> STATE_VEHICLES_SHIFT;
    const each = Math.trunc(room / Math.max(1, UNITS[typeOf(u)]!.lifts));
    return { inside: ((stateOf(u) >> STATE_LOAD_SHIFT) & STATE_LOAD) + vehicles * each, room, vehicles };
  },
  rider: (u, c) => u !== c && UNITS[typeOf(u)] !== undefined && placesFor(typeOf(u), typeOf(c)) > 0,
  fieldAt(spot) {
    for (let f = 0; f < map.fields.length; f++) {
      const d = map.fields[f]!;
      if (Math.hypot(spot.x / SUB - d.x - 0.5, spot.y / SUB - d.y - 0.5) <= d.radius + 0.5) return f;
    }
    return -1;
  },
};

/** Whether an enemy building the player knows of (not a wall) is near enough for unit u's charge. */
function enemyBuildingNear(u: number): boolean {
  const x = (next[u * UNIT_STRIDE + U_X] ?? 0) / SUB;
  const y = (next[u * UNIT_STRIDE + U_Y] ?? 0) / SUB;
  return placed.some((b) => {
    const t = BUILDINGS[b.type]!;
    if (!isFoe(b.owner) || b.state === B_GONE || t.role === 'wall') return false;
    const dx = Math.max(b.tx - x, 0, x - b.tx - t.w);
    const dy = Math.max(b.ty - y, 0, y - b.ty - t.h);
    return Math.hypot(dx, dy) <= COMBAT.charge.seekTiles;
  });
}

const controls = new Controls(host);
const recognizer = new GestureRecognizer();
controls.onChange = () => {
  refreshPlayUi();
  refreshBuildingPanel();
};

perf.onSample((sample) => {
  hud.update(sample, perf.recent);
  run.addSample(sample);
  if (isLab() && !paused && !overShown && !document.hidden) fight.add(sample);
  // The long test shows what the device does with everything on; the speed test plays as a match does, but keeps its models.
  if (run.running || settings.fps30 || paused || document.hidden) ease.reset(false);
  else if (ease.add(sample.fps, scene.crowd, setup !== SPEED_TEST)) {
    scene.eased = ease.steps;
    scene.sharp = ease.sharp;
    leastSharp = Math.min(leastSharp, ease.sharp);
  }
});

let lastFrame = performance.now();
let skip = false;
function loop(now: number): void {
  requestAnimationFrame(loop);
  // Battery saver: draw every other screen refresh (30 fps on a 60 Hz iPad).
  skip = settings.fps30 && !run.running && setup !== SPEED_TEST ? !skip : false;
  if (skip) return;
  handleGestures(recognizer.update(now));
  controls.prune();
  syncSelection();
  syncTargets();
  scene.rig.update(now - lastFrame);
  listen(now);
  lastFrame = now;
  const t = paused ? 1 : Math.min((now - lastSnapshotAt) / updateMs, 1);
  scene.updateUnits(prev, next, unitCount, t, now);
  scene.render();
  perf.frame(now, () => scene.stats());
  if (loadingScreen.open) {
    // Behind a menu nothing runs, so there is no update to wait for.
    if (behind === 'waits' && covered()) behind = 0;
    // The first picture of a match takes longest: models and landscape go to the graphics chip.
    if (behind !== 'waits' && ++behind === 3) loadingScreen.ready();
  }
}
requestAnimationFrame(loop);

// ---- buttons ---------------------------------------------------------------

const unitButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-units]')];
const scaleButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-scale]')];
const shadowButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-shadows]')];
const detailButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-detail]')];

const volumeSliders = [...document.querySelectorAll<HTMLInputElement>('[data-volume]')];
const captionButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-captions]')];

/** What is said when the volume of the voices is set. */
const SAMPLE = LINES.find((l) => l.who === 'base' && l.event === 'start')!;

/** On the iPad a slider moves only when its knob is caught: here a finger anywhere on it takes the knob along. */
function slideAnywhere(s: HTMLInputElement): void {
  const KNOB = 30;
  const follow = (e: PointerEvent): void => {
    const r = s.getBoundingClientRect();
    const share = Math.max(0, Math.min(1, (e.clientX - r.left - KNOB / 2) / (r.width - KNOB)));
    const value = String(Math.round((share * 100) / Number(s.step)) * Number(s.step));
    if (value === s.value) return;
    s.value = value;
    s.dispatchEvent(new Event('input'));
  };
  let finger = -1;
  for (const type of ['touchstart', 'mousedown'] as const) s.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  s.addEventListener('pointerdown', (e) => {
    if (finger >= 0 || e.button !== 0) return;
    finger = e.pointerId;
    s.setPointerCapture(finger);
    follow(e);
  });
  s.addEventListener('pointermove', (e) => {
    if (e.pointerId === finger) follow(e);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    s.addEventListener(type, (e) => {
      if (e.pointerId !== finger) return;
      finger = -1;
      s.dispatchEvent(new Event('change'));
    });
  }
}

function refreshSound(): void {
  for (const s of volumeSliders) {
    const loud = settings[s.dataset.volume as (typeof BUSES)[number]];
    s.value = String(loud);
    s.style.setProperty('--at', String(loud / 100));
    s.setAttribute('aria-valuetext', loud ? `${loud}%` : 'Off');
    setText(s.parentElement!.querySelector('output')!, loud ? `${loud}%` : 'Off');
  }
  for (const b of captionButtons) b.setAttribute('aria-pressed', String((b.dataset.captions === 'on') === settings.captions));
}
for (const s of volumeSliders) {
  const bus = s.dataset.volume as (typeof BUSES)[number];
  s.addEventListener('input', () => {
    settings[bus] = Number(s.value);
    sound.setVolumes(settings);
    refreshSound();
  });
  // Let go: keep it, and let hear how loud it is now. The music is playing anyway.
  s.addEventListener('change', () => {
    saveSettings();
    if (bus === 'effects') sound.play('order');
    if (bus === 'voices') sound.say(SAMPLE);
  });
  slideAnywhere(s);
}
for (const b of captionButtons) {
  b.addEventListener('click', () => {
    settings.captions = b.dataset.captions === 'on';
    if (!settings.captions) captionEl.classList.remove('show');
    saveSettings();
    refreshSound();
  });
}
refreshSound();

function refreshButtons(): void {
  for (const b of unitButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.units) === settings.units));
  for (const b of scaleButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.scale) === settings.scale));
  for (const b of shadowButtons) b.setAttribute('aria-pressed', String((b.dataset.shadows === 'on') === settings.shadows));
  for (const b of detailButtons) b.setAttribute('aria-pressed', String((b.dataset.detail === 'on') === settings.detail));
  const busy = run.running;
  for (const b of [...unitButtons, ...scaleButtons, ...shadowButtons, ...detailButtons, repeatBtn, lastBtn]) b.disabled = busy;
  runBtn.textContent = busy ? 'Stop test' : runLabel;
  document.body.dataset.runStatus = run.record?.status ?? 'idle';
}

for (const b of unitButtons) {
  b.addEventListener('click', () => {
    settings.units = Number(b.dataset.units);
    saveSettings();
    startWorld(mode);
    refreshButtons();
  });
}
for (const b of scaleButtons) {
  b.addEventListener('click', () => {
    settings.scale = Number(b.dataset.scale);
    scene.setPixelScale(settings.scale);
    saveSettings();
    refreshButtons();
  });
}
for (const b of shadowButtons) {
  b.addEventListener('click', () => {
    settings.shadows = b.dataset.shadows === 'on';
    scene.setShadows(settings.shadows);
    saveSettings();
    refreshButtons();
  });
}
for (const b of detailButtons) {
  b.addEventListener('click', () => {
    settings.detail = b.dataset.detail === 'on';
    scene.setSimple(!settings.detail);
    saveSettings();
    refreshButtons();
  });
}

runBtn.addEventListener('click', () => {
  if (run.running) {
    run.end('stopped');
    return;
  }
  startWorld('stress');
  closeOverlays();
  setHud(true);
  perf.restartWindow();
  run.start(
    {
      units: settings.units,
      scale: settings.scale,
      shadows: settings.shadows,
      screen: describeScreen(),
      userAgent: navigator.userAgent,
      version: __APP_VERSION__,
    },
    testMs,
    performance.now(),
  );
  void keepAwake(true);
  refreshButtons();
});

run.onProgress = (elapsed, total) => {
  hud.testLine = `TEST RUNNING ${clock(elapsed)} / ${clock(total)} · keep the app open`;
};

run.onFinish = (rec) => {
  hud.testLine = '';
  void keepAwake(false);
  refreshButtons();
  if (rec.status === 'finished') {
    showResults(rec, 'Checking repeatability…');
    void repeatCheck(rec.settings.units).then((r) => {
      run.setRepeat(r.checksums, r.ticks);
      showResults(rec);
    });
  } else if (rec.status !== 'left') {
    showResults(rec);
  }
  // A run ended by leaving the app is shown when the app comes back.
};

repeatBtn.addEventListener('click', () => {
  repeatBtn.disabled = true;
  toast('Repeat check running…');
  void repeatCheck(settings.units).then((r) => {
    const [a, b] = r.checksums;
    toast(a === b ? `Repeat check passed: checksum ${a} both times` : `Repeat check FAILED: ${a} and ${b}`, 6000);
    document.body.dataset.repeat = a === b ? 'pass' : 'fail';
    refreshButtons();
  });
});

lastBtn.addEventListener('click', () => {
  const rec = run.lastRecord();
  if (rec) showResults(rec);
  else toast('No test results yet.');
});

$('#close-btn').addEventListener('click', () => {
  resultsEl.hidden = true;
});

$('#copy-btn').addEventListener('click', () => {
  const text = resultsText.textContent ?? '';
  const copied = (): void => toast('Results copied. Paste them into your message.');
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(copied, () => copyBySelection(text) && copied());
  } else if (copyBySelection(text)) {
    copied();
  }
});

/** Older fallback: select the text and copy it. */
function copyBySelection(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  if (!ok) toast('Copy was blocked: press and hold the text to select it.');
  return ok;
}

function showResults(rec: RunRecord, note = ''): void {
  const pass = judge(rec).every((c) => c.pass);
  resultsTitle.textContent = note || (pass ? 'Stress test: PASS' : 'Stress test: FAIL');
  resultsText.textContent = formatReport(rec);
  resultsEl.hidden = false;
  if (!note) run.markSeen(rec);
  document.body.dataset.result = note ? 'pending' : pass ? 'pass' : 'fail';
}

function repeatCheck(units: number): Promise<VerifyResult> {
  return new Promise((resolve) => {
    const w = new Worker(new URL('./sim/verify.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<VerifyResult>) => {
      w.terminate();
      resolve(e.data);
    };
    const req: VerifyRequest = { seed: SEED, unitCount: units, ticks: REPEAT_TICKS };
    w.postMessage(req);
  });
}

// ---- keeping the screen on, and leaving the app ----------------------------

let wakeLock: WakeLockSentinel | null = null;
async function keepAwake(on: boolean): Promise<void> {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    // Not allowed here; the guide asks for Auto-Lock to be set to Never.
  }
}

// iPadOS wakes sound only for a finished tap. Sound also needs waking after a call or an alarm.
for (const type of ['pointerup', 'click', 'keydown'] as const) document.addEventListener(type, () => sound.unlock(), { capture: true });
// Every button answers.
document.addEventListener('click', (e) => {
  if (e.target instanceof Element && e.target.closest('button')) sound.play('tap', 0.7);
});
document.addEventListener('visibilitychange', () => {
  sound.setHidden(document.hidden);
  if (document.hidden) {
    // Leaving the app pauses drawing, so the run can't be judged fairly.
    if (run.running) run.end('left');
    requestSave('leaving');
    handleGestures(recognizer.reset());
  } else {
    perf.restartWindow();
    const unseen = run.recoverUnseen();
    if (unseen) showResults(unseen);
  }
});

// Show results the owner hasn't seen, such as a run cut short by a crash or by leaving the app.
const unseen = run.recoverUnseen();
if (unseen) showResults(unseen);

// ---- touch on the battlefield ----------------------------------------------

const boxEl = $('#box');
const ringEl = $('#hold-ring');

/** Pointer position on the battlefield, which starts below the status bar strip. */
function pointerInput(e: PointerEvent) {
  return {
    id: e.pointerId,
    x: e.clientX - viewLeft,
    y: e.clientY - viewTop,
    t: e.timeStamp || performance.now(),
    type: e.pointerType,
    button: e.button,
  };
}

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (paused) return;
  e.preventDefault();
  handleGestures(recognizer.down(pointerInput(e)));
});
window.addEventListener('pointermove', (e) => {
  if (recognizer.pointerCount) handleGestures(recognizer.move(pointerInput(e)));
});
window.addEventListener('pointerup', (e) => {
  if (recognizer.pointerCount) handleGestures(recognizer.up(pointerInput(e)));
});
window.addEventListener('pointercancel', (e) => {
  handleGestures(recognizer.cancel(pointerInput(e)));
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (paused) return;
    const lines = e.deltaMode === 1 ? 33 : 1;
    handleGestures(recognizer.wheel(e.clientX - viewLeft, e.clientY - viewTop, e.deltaY * lines));
  },
  { passive: false },
);

function handleGestures(events: GestureEvent[]): void {
  for (const e of events) {
    switch (e.kind) {
      case 'boxStart':
      case 'boxMove':
        // Dragging a building or a wall into place selects nothing: no selection box.
        boxEl.hidden = controls.placement !== null;
        boxEl.style.left = `${viewLeft + Math.min(e.x0, e.x1)}px`;
        boxEl.style.top = `${viewTop + Math.min(e.y0, e.y1)}px`;
        boxEl.style.width = `${Math.abs(e.x1 - e.x0)}px`;
        boxEl.style.height = `${Math.abs(e.y1 - e.y0)}px`;
        break;
      case 'boxEnd':
      case 'boxCancel':
        boxEl.hidden = true;
        break;
      case 'holdProgress':
        ringEl.hidden = false;
        ringEl.style.left = `${viewLeft + e.x}px`;
        ringEl.style.top = `${viewTop + e.y}px`;
        ringEl.style.setProperty('--p', e.progress.toFixed(3));
        break;
      case 'holdEnd':
      case 'hold':
        ringEl.hidden = true;
        break;
      case 'camera':
        scene.rig.pan(e.x, e.y, e.dx, e.dy, e.scale);
        break;
      case 'zoom':
        scene.rig.zoomAt(e.x, e.y, e.scale);
        break;
      default:
        break;
    }
    if (e.kind === 'camera' || e.kind === 'zoom') refreshViewLabel();
    controls.gesture(e);
    document.body.dataset.lastGesture = e.kind;
  }
}

function hideGestureMarks(): void {
  boxEl.hidden = true;
  ringEl.hidden = true;
}

/** Copies the selection into the scene for rings and health bars. */
let shownSelection: readonly number[] = [];
function syncSelection(): void {
  const sel = controls.selection;
  if (sel === shownSelection) return;
  for (const u of shownSelection) scene.selected[u] = 0;
  for (const u of sel) scene.selected[u] = 1;
  shownSelection = sel;
}

/** Marks in red the units and buildings the selection was told to attack, and in blue those it goes into or repairs. */
function syncTargets(): void {
  const buildings = new Set<number>();
  const units = new Set<number>();
  const entered = new Set<number>();
  const boarded = new Set<number>();
  for (const u of controls.selection) {
    const t = next[u * UNIT_STRIDE + U_AIMS_AT] ?? -1;
    const order = next[u * UNIT_STRIDE + U_ORDER];
    const enters = order === ORDER_ENTER || order === ORDER_MEND;
    if (t >= unitCount) (enters ? entered : buildings).add(t - unitCount);
    else if (t >= 0) (enters ? boarded : units).add(t);
  }
  scene.setTargets(buildings, [...units], entered, [...boarded]);
}

// ---- side buttons, command bar, groups and menus ------------------------------

const sideCommands = $('#commands');
const groupsEl = $('#groups');
const commandButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-cmd]')];
const groupButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-group]')];
const selectionInfo = $('#selection-info');
const unloadBtn = $<HTMLButtonElement>('#unload-btn');
for (const b of commandButtons) setIcon(b, b.dataset.cmd!);
for (const [id, name] of [['main-menu-btn', 'main'], ['menu-btn', 'menu'], ['view-btn', 'view'], ['help-btn', 'help'], ['groups-btn', 'groups'], ['production-btn', 'build'], ['commands-btn', 'commands']] as const) setIcon($(`#${id}`), name);
const viewLabel = $('#view-label');

/** A picture of a unit or building type, taken from its model. */
function pictureOf(what: 'unit' | 'building', type: number): HTMLImageElement {
  const img = document.createElement('img');
  img.className = 'pic';
  img.alt = '';
  img.draggable = false;
  scene.picture(what, type, (src) => (img.src = src));
  return img;
}
const menuEl = $('#menu');
const mainMenuEl = $('#main-menu');
const menuPicture = new MenuPicture(mainMenuEl);
const setupEl = $('#setup');
const helpEl = $('#help');
const hudEl = $('#hud');
const econEl = $('#econ');
const buildEl = $('#build');
const cardsEl = $('#cards');
const placeBar = $('#place-bar');
const placeText = $('#place-text');
const productionBtn = $<HTMLButtonElement>('#production-btn');
const tabButtons = [...document.querySelectorAll<HTMLButtonElement>('#build [data-tab]')];
let buildTab: 'base' | 'defense' | 'units' = 'base';
const bpanelEl = $('#bpanel');
const sellBtn = $<HTMLButtonElement>('#bp-sell');
const repairBtn = $<HTMLButtonElement>('#bp-repair');
const pauseBtn = $<HTMLButtonElement>('#bp-pause');
const stopRepairBtn = $<HTMLButtonElement>('#bp-stop');
/** Taps on Pause right after Repair, in the same spot, are a double tap: they don't count until then. */
let pauseFrom = 0;
const minimapEl = $<HTMLCanvasElement>('#minimap');
const minimap = new Minimap(minimapEl);

function sendCommand(command: Command): void {
  worker.postMessage({ type: 'command', command } satisfies ToWorker);
}

/** Whether power was short and Scrap gone a moment ago; unknown in a match that just opened. */
let lowPower: boolean | null = null;
let broke: boolean | null = null;
/** Scrap and power in the top bar. */
function refreshEconomy(): void {
  if (playerBuf.length < PLAYER_STRIDE) return;
  const scrap = playerBuf[1]!;
  const made = playerBuf[2]!;
  const used = playerBuf[3]!;
  $('#scrap').textContent = `Scrap ${scrap.toLocaleString('en-US')}`;
  const faster = FACTIONS[matchFaction]!.gridSurplus ? gridSurplus(made - used) : 0;
  const [surge, backup] = [PS_SURGE, PS_BACKUP].map((k) => seconds(playerBuf[k]!));
  $('#power-text').textContent = `Power ${used} / ${made}${faster ? ` · fire +${faster}%` : ''}${surge ? ` · Surge ${surge} s` : used > made && backup ? ` · backup ${backup} s` : ''}`;
  const meter = $('#power .meter i');
  meter.style.width = `${made > 0 ? Math.min(100, (used / made) * 100) : used > 0 ? 100 : 0}%`;
  econEl.classList.toggle('low', used > made);
  document.body.dataset.scrap = String(scrap);
  if (used > made && lowPower === false) news('power');
  lowPower = used > made;
  if (scrap <= 0 && broke === false) news('poor');
  broke = scrap <= 0;
  if (!buildEl.hidden) refreshCards();
}

const capstonesEl = $('#capstones');

/** Updates until player `p`'s Capstone can strike, 0 when it is ready, or null without one. */
function strikeTime(p: number): number | null {
  const v = playerBuf[p * PLAYER_STRIDE + PS_STRIKE] ?? 0;
  return v > 0 ? v - 1 : null;
}

/** Opens the aiming of your Capstone `id` with its square in the middle of the screen. */
function aimStrike(id: number): void {
  const b = placed[id];
  if (!b) return;
  const centre = scene.pick(scene.rig.viewWidth / 2, scene.rig.viewHeight / 2);
  controls.startStrike(id, b.type, centre ? { x: centre.x * SUB, y: centre.z * SUB } : homeSpot());
}

/** A line for every player's Capstone: whose it is, what it does and how long until it can. Yours is a button. */
function refreshCapstones(): void {
  const owners = isLab() ? [] : looks.map((_, p) => p).filter((p) => strikeTime(p) !== null);
  capstonesEl.hidden = owners.length === 0;
  const key = owners.join();
  if (capstonesEl.dataset.key !== key) {
    capstonesEl.dataset.key = key;
    capstonesEl.replaceChildren(
      ...owners.map((p) => {
        const row = document.createElement(p === 0 && !watching ? 'button' : 'span');
        row.dataset.player = String(p);
        row.style.setProperty('--who', looks[p]!.colour);
        if (p === 0) {
          row.addEventListener('click', () => {
            const id = placed.findIndex((b) => b.owner === 0 && b.state === B_DONE && BUILDINGS[b.type]!.strike);
            if (id < 0) return;
            sound.unlock();
            if (strikeTime(0) === 0) aimStrike(id);
            else controls.selectBuilding(id);
          });
        }
        return row;
      }),
    );
  }
  for (const row of capstonesEl.children as HTMLCollectionOf<HTMLElement>) {
    const p = Number(row.dataset.player);
    const wait = strikeTime(p)!;
    const what = BUILDINGS.find((t) => t.faction === matchFactions[p] && t.strike)!.strike!.name;
    setText(row, `${p === 0 ? '' : `${playerName(p)}: `}${what} ${wait === 0 ? (p === 0 ? 'ready: tap to aim' : 'ready') : clock(seconds(wait) * 1000)}`);
    row.classList.toggle('ready', wait === 0);
  }
}

/** Building cards for the player's faction, with what each still needs. */
/** Whether a building's weapon can't hit anything on the ground. */
function airOnly(weapon: number): boolean {
  return weapon >= 0 && !WEAPONS[weapon]!.ground;
}

/** What a tech building does for whoever holds it. */
function techUse(t: (typeof BUILDINGS)[number]): string {
  if (t.heals) return 'heals your soldiers near it';
  if (t.mends) return 'repairs your vehicles near it';
  return 'Scrap grows back faster in the fields your harvesters work';
}

/** What a unit's card says of it: what an Engineer is for, or where the unit is trained. */
function unitUse(u: number, where: readonly string[]): string {
  return UNITS[u]!.engineer ? 'Repairs buildings, and occupies tech buildings on the map' : `Trained at the ${where.join(' or ')}`;
}

/** A short note on a building's card and panel, when what it does isn't obvious. */
function purpose(t: (typeof BUILDINGS)[number]): string {
  if (t.role === 'tech') return ` · ${techUse(t)}`;
  if (t.scrubTiles) return ' · minimap, and clears enemy gas near it';
  if (t.role === 'repair' && FACTIONS[t.faction]!.decon) return ' · repairs vehicles near it and washes acid off';
  if (t.replaces >= 0) return ` · draw it over ${BUILDINGS[t.replaces]!.name}s to thicken them`;
  if (COMBAT.upgrades.some((u) => u.at === t.id)) return ' · researches upgrades';
  if (t.strike) return ` · ${t.strike.name}: ${t.strike.note}`;
  if (t.heals) return ' · Tier 3, and heals soldiers near it';
  if (t.role === 'pad') return ' · builds Sky Cranes and hooks up their Pillboxes';
  if (t.role === 'bank') return ' · backup power for defenses, and Surge';
  return airOnly(t.weapon) ? ' · hits aircraft only' : t.role === 'repair' ? ' · repairs vehicles near it' : t.role === 'fence' ? ' · live fence to the next pylon' : t.garrison ? ` · room for ${t.garrison} soldiers` : '';
}

function addSpan(to: Element, className: string, text: string): HTMLSpanElement {
  const span = Object.assign(document.createElement('span'), { className, textContent: text });
  to.append(span);
  return span;
}

/** A card of the build menu: its picture, name and cost. What it is for and what it needs are for `explain` and for screen readers. */
function fillCard(b: HTMLButtonElement, name: string, picture: HTMLImageElement, cost: number, use: string, needs: string): void {
  addSpan(b, 'well', '').append(picture);
  b.append(Object.assign(document.createElement('strong'), { textContent: name }));
  addSpan(addSpan(b, 'chips', ''), 'cost', cost.toLocaleString('en-US'));
  addSpan(b, 'use', use);
  addSpan(b, 'why', needs);
}

const cardInfo = $('#card-info');
/** Says under the cards what a card is for and what it still needs; with no name, how the menu works. */
function explain(name = '', use = '', needs = ''): void {
  cardInfo.replaceChildren();
  if (!name) {
    cardInfo.textContent = buildTab === 'units' ? '' : 'Tap a locked one to see what it needs.';
    return;
  }
  cardInfo.append(Object.assign(document.createElement('b'), { textContent: name }), use ? `: ${use}. ` : ' ');
  if (needs) addSpan(cardInfo, 'needs', `${needs}.`);
}

function refreshCards(): void {
  for (const b of tabButtons) b.setAttribute('aria-selected', String(b.dataset.tab === buildTab));
  $('#batch-units').hidden = buildTab !== 'units';
  if (cardInfo.dataset.tab !== buildTab) {
    cardInfo.dataset.tab = buildTab;
    explain();
  }
  if (buildTab === 'units') {
    refreshUnitCards();
    return;
  }
  const want = BUILDINGS.filter(
    (t) => t.faction === matchFaction && t.role !== 'hq' && (t.role !== 'capstone' || placeWorld.capstones !== 0) && (t.role === 'defense' || drawnInLines(t.index)) === (buildTab === 'defense'),
  );
  const key = want.map((t) => `${t.index}:${lockReason(placeWorld, 0, matchFaction, t.index)}`).join(',');
  if (cardsEl.dataset.key === key) return;
  cardsEl.dataset.key = key;
  cardsEl.replaceChildren(
    ...want.map((t) => {
      const why = lockReason(placeWorld, 0, matchFaction, t.index);
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.building = t.id;
      b.classList.toggle('locked', why !== PLACE_OK);
      let note = '';
      if (why === PLACE_LOCKED) {
        const missing = t.requires.filter((r) => !placed.some((p) => p.owner === 0 && p.type === r && p.state === B_DONE));
        note = `Needs ${missing.map((r) => BUILDINGS[r]!.name).join(' and ')}`;
      } else if (why !== PLACE_OK) {
        note = PLACE_MESSAGES[why] ?? '';
      }
      const use = purpose(t).replace(/^ · /, '');
      fillCard(b, t.name, pictureOf('building', t.index), t.cost, use, note);
      if (t.power !== 0) addSpan(b.querySelector('.chips')!, `power${t.power > 0 ? ' more' : ''}`, `${t.power > 0 ? '+' : '−'}${Math.abs(t.power)}`);
      if (t.tier > 1) addSpan(b.querySelector('.well')!, 'tier', `Tier ${t.tier}`);
      b.addEventListener('click', () => {
        explain(t.name, use, note);
        if (lockReason(placeWorld, 0, matchFaction, t.index) !== PLACE_OK) {
          toast(note || 'Not available yet');
          return;
        }
        buildEl.hidden = true;
        const centre = scene.pick(scene.rig.viewWidth / 2, scene.rig.viewHeight / 2);
        const at = centre ? { x: centre.x * SUB, y: centre.z * SUB } : homeSpot();
        controls.startPlacing(t.index, at);
      });
      return b;
    }),
  );
}

/** The player's finished buildings that train unit `u`. */
function producersOf(u: number): number[] {
  const out: number[] = [];
  for (let id = 0; id < placed.length; id++) if (trains(id) && BUILDINGS[placed[id]!.type]!.trains.includes(u)) out.push(id);
  return out;
}

/** How many units one tap adds to a queue, or takes off it. */
let batch = 1;
const batchButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-batch]')];
function setBatch(n: number): void {
  batch = n;
  for (const b of batchButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.batch) === n));
}
for (const b of batchButtons) b.addEventListener('click', () => setBatch(Number(b.dataset.batch)));
setBatch(1);

/** How many of unit `u` wait in building `id`'s queue. */
function queuedAt(id: number, u: number): number {
  for (let k = 0; k < QUEUE_GROUPS; k++) if (bval(id, BS_QUEUE + 2 * k) === u) return bval(id, BS_QUEUE + 2 * k + 1);
  return 0;
}

/** Queues unit `u` at the building that trains it with the shortest queue. */
function queueUnit(u: number): void {
  const needs = unitNeeds({ buildings: placed }, 0, u);
  if (needs >= 0) {
    toast(`Needs ${BUILDINGS[needs]!.name}`);
    sound.play('cancel');
    return;
  }
  const at = producersOf(u)
    .filter((id) => queuedAt(id, u) < ECONOMY.queueLength)
    .sort((a, b) => bval(a, BS_QUEUE_LEN) - bval(b, BS_QUEUE_LEN) || a - b)[0];
  if (at === undefined) {
    toast(producersOf(u).length ? `Every queue is full (${ECONOMY.queueLength} ${UNITS[u]!.name})` : 'Nothing can train that yet');
    sound.play('cancel');
    return;
  }
  sendCommand({ kind: CMD_QUEUE, units: [], target: at, unit: u, count: batch });
  sound.play('order');
}

/** Unit cards: what the faction's barracks and factories train. */
function refreshUnitCards(): void {
  const units: number[] = [];
  for (const t of BUILDINGS) {
    if (t.faction !== matchFaction) continue;
    for (const u of t.trains) if (!units.includes(u)) units.push(u);
  }
  const queued = (u: number): number => producersOf(u).reduce((n, id) => n + queuedAt(id, u), 0);
  const key = 'units:' + units.map((u) => `${u}:${producersOf(u).length}:${queued(u)}:${unitNeeds({ buildings: placed }, 0, u)}`).join(',');
  if (cardsEl.dataset.key === key) return;
  cardsEl.dataset.key = key;
  cardsEl.replaceChildren(
    ...units.map((u) => {
      const t = UNITS[u]!;
      const makers = producersOf(u);
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.unit = t.id;
      const needs = unitNeeds({ buildings: placed }, 0, u);
      b.classList.toggle('locked', makers.length === 0 || needs >= 0);
      const where = BUILDINGS.filter((x) => x.faction === matchFaction && x.trains.includes(u)).map((x) => x.name);
      const note = makers.length === 0 ? `Needs ${where.join(' or ')}` : needs >= 0 ? `Needs ${BUILDINGS[needs]!.name}` : '';
      fillCard(b, t.name, pictureOf('unit', u), t.cost, unitUse(u, where), note);
      addSpan(b.querySelector('.chips')!, 'time', `${Math.ceil(t.cost / 60)} s`);
      const n = queued(u);
      addSpan(b.querySelector('.well')!, 'count', n ? `${n} queued` : '');
      b.addEventListener('click', () => explain(t.name, unitUse(u, where), note));
      b.addEventListener('click', () => queueUnit(u));
      return b;
    }),
  );
}

/** Changes a button's text only when it is new. Rewriting it on every update, under a finger that is still down, can make Safari drop the tap. */
function setText(b: HTMLElement, text: string): void {
  if (b.textContent !== text) b.textContent = text;
}

let sellArmedFor = -1;
let sellTimer: ReturnType<typeof setTimeout> | undefined;

/** The selected building's panel: name, state, HP, queue, Repair and Sell. */
function refreshBuildingPanel(): void {
  let id = controls.selectedBuilding;
  const b = id >= 0 ? placed[id] : undefined;
  if (id >= 0 && (!b || b.state === B_GONE || b.owner !== 0)) {
    controls.selectBuilding(-1);
    return;
  }
  if (!b || mode !== 'match') {
    bpanelEl.hidden = true;
    scene.setBuildingMark(null);
    id = -1;
    return;
  }
  if (!buildEl.hidden) buildEl.hidden = true;
  bpanelEl.hidden = false;
  const t = BUILDINGS[b.type]!;
  const hp = bval(id, BS_HP);
  const work = bval(id, BS_WORKING);
  const halted = work & 8 ? ' · paused' : work & 4 ? '' : ' · waiting for Scrap';
  const repairing = (work & 2) !== 0;
  $('#bp-name').textContent = t.name;
  const pic = $('#bp-pic');
  if (pic.dataset.type !== String(b.type)) {
    pic.dataset.type = String(b.type);
    pic.replaceChildren(pictureOf('building', b.type));
  }
  $('#bp-status').textContent =
    b.state === B_DONE
      ? `HP ${hp} / ${t.hp}${t.power ? ` · ${t.power > 0 ? '+' : ''}${t.power} power` : ''}${t.role === 'tech' ? `${purpose(t)} · tap Unload to call your Engineer out` : t.garrison ? ` · ${bval(id, BS_INSIDE)} of ${t.garrison} soldiers inside` : purpose(t)}${work & 16 ? ' · corroded: takes more damage' : ''}${repairing ? ` · repairing ${Math.floor((hp * 100) / t.hp)}%${halted}` : ''}`
      : `Going up: ${Math.floor(bval(id, BS_PROGRESS) / 10)}%${halted}`;
  $('#bpanel .hp i').style.width = `${Math.max(0, Math.min(100, (hp / t.hp) * 100))}%`;
  const training = b.state === B_DONE && t.trains.length > 0;
  $('#bp-train').hidden = !training;
  if (training) {
    const qlen = bval(id, BS_QUEUE_LEN);
    const slots = $('#bp-queue');
    const key = `${id}:` + Array.from({ length: 2 * QUEUE_GROUPS }, (_, k) => bval(id, BS_QUEUE + k)).join(',') + ':' + t.trains.map((u) => unitNeeds({ buildings: placed }, 0, u)).join(',');
    if (slots.dataset.key !== key) {
      slots.dataset.key = key;
      slots.replaceChildren(
        ...Array.from({ length: Math.max(4, t.trains.length) }, (_, k) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          const u = bval(id, BS_QUEUE + 2 * k);
          btn.disabled = u < 0;
          if (u >= 0) {
            btn.append(Object.assign(document.createElement('b'), { textContent: `${bval(id, BS_QUEUE + 2 * k + 1)}×` }), ` ${UNITS[u]!.name}`);
          }
          if (k === 0) btn.append(Object.assign(document.createElement('span'), { className: 'bar' }));
          btn.addEventListener('click', () => {
            sendCommand({ kind: CMD_DEQUEUE, units: [], target: id, unit: u, count: batch });
            sound.play('cancel');
          });
          return btn;
        }),
      );
      const adds = $('#bp-units');
      adds.replaceChildren(
        ...t.trains.map((u) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.unit = UNITS[u]!.id;
          const needs = unitNeeds({ buildings: placed }, 0, u);
          fillCard(btn, UNITS[u]!.name, pictureOf('unit', u), UNITS[u]!.cost, '', needs >= 0 ? `Needs ${BUILDINGS[needs]!.name}` : '');
          btn.classList.toggle('locked', needs >= 0);
          btn.addEventListener('click', () => {
            if (needs >= 0) {
              toast(`Needs ${BUILDINGS[needs]!.name}`);
              sound.play('cancel');
              return;
            }
            if (queuedAt(id, u) >= ECONOMY.queueLength) {
              toast(`${ECONOMY.queueLength} ${UNITS[u]!.name} is the most in one queue`);
              sound.play('cancel');
              return;
            }
            sendCommand({ kind: CMD_QUEUE, units: [], target: id, unit: u, count: batch });
            sound.play('order');
          });
          return btn;
        }),
      );
    }
    const bar = slots.querySelector<HTMLElement>('.bar');
    if (bar) bar.style.width = qlen > 0 ? `${bval(id, BS_QUEUE_PROGRESS) / 10}%` : '0';
  }
  refreshUpgrades(id, b.state === B_DONE ? COMBAT.upgrades.filter((u) => u.at === t.id) : []);
  // Once started, a repair goes on until the building is whole, unless it is paused or cancelled.
  repairBtn.hidden = b.state !== B_DONE || repairing;
  repairBtn.disabled = hp >= t.hp;
  pauseBtn.hidden = b.state === B_DONE && !repairing;
  setText(pauseBtn, work & 8 ? 'Continue' : 'Pause');
  stopRepairBtn.hidden = b.state !== B_DONE || !repairing;
  sellBtn.hidden = t.role === 'hq' || t.role === 'tech';
  const back = b.state === B_DONE ? Math.floor(t.cost / 2) : Math.floor((t.cost * bval(id, BS_PROGRESS)) / 1000);
  setText(sellBtn, sellArmedFor === id ? `Tap again to sell (+${back})` : b.state === B_DONE ? 'Sell' : 'Cancel site');
  sellBtn.classList.toggle('armed', sellArmedFor === id);
  const rx = bval(id, BS_RALLY_X);
  scene.setBuildingMark({
    type: b.state === B_DONE ? b.type : undefined,
    tx: b.tx,
    ty: b.ty,
    w: t.w,
    h: t.h,
    height: b.state === B_DONE ? buildingHeight(t) : 0.3,
    ...(training && rx >= 0 ? { rallyX: rx / SUB, rallyZ: bval(id, BS_RALLY_Y) / SUB } : {}),
  });
}

/** The research buttons in the panel of building `id`: tap to start, tap again to stop. */
function refreshUpgrades(id: number, list: typeof COMBAT.upgrades): void {
  const box = $('#bp-research');
  box.hidden = list.length === 0;
  if (list.length === 0) return;
  const have = playerBuf[PS_UPGRADES] ?? 0;
  const at = placed.map((b, k) => (b.owner === 0 && b.state === B_DONE ? bval(k, BS_RESEARCH) : 0));
  const row = $('#bp-upgrades');
  if (row.dataset.key !== String(id)) {
    row.dataset.key = String(id);
    row.replaceChildren(
      ...list.map((up) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.upgrade = up.id;
        btn.append(document.createElement('span'), Object.assign(document.createElement('i'), { className: 'bar' }));
        btn.addEventListener('click', () => {
          const k = COMBAT.upgrades.indexOf(up);
          const stop = bval(id, BS_RESEARCH) === k + 1;
          sendCommand({ kind: CMD_RESEARCH, units: [], target: id, upgrade: stop ? -1 : k });
          sound.play(stop ? 'cancel' : 'order');
        });
        return btn;
      }),
    );
  }
  list.forEach((up, n) => {
    const k = COMBAT.upgrades.indexOf(up);
    const btn = row.children[n] as HTMLButtonElement;
    const done = ((have >> k) & 1) === 1;
    const mine = bval(id, BS_RESEARCH) === k + 1;
    const progress = mine ? bval(id, BS_RESEARCH_PROGRESS) / 10 : 0;
    btn.disabled = done || (!mine && at.includes(k + 1));
    setText(btn.firstElementChild as HTMLElement, `${up.name}\n${done ? 'Done' : mine ? `${Math.floor(progress)}%\nStop` : `${up.note}\n${up.cost}`}`);
    (btn.lastElementChild as HTMLElement).style.width = `${progress}%`;
  });
}

sellBtn.addEventListener('click', () => {
  const id = controls.selectedBuilding;
  if (id < 0) return;
  if (sellArmedFor !== id) {
    sellArmedFor = id;
    clearTimeout(sellTimer);
    sellTimer = setTimeout(() => {
      sellArmedFor = -1;
      refreshBuildingPanel();
    }, 3000);
  } else {
    sellArmedFor = -1;
    sendCommand({ kind: CMD_SELL, units: [], target: id });
    sound.play('order');
  }
  refreshBuildingPanel();
});
repairBtn.addEventListener('click', () => {
  const id = controls.selectedBuilding;
  if (id < 0) return;
  sendCommand({ kind: CMD_REPAIR, units: [], target: id });
  pauseFrom = performance.now() + 700;
  sound.play('order');
});
pauseBtn.addEventListener('click', () => {
  const id = controls.selectedBuilding;
  if (id < 0 || performance.now() < pauseFrom) return;
  sendCommand({ kind: CMD_PAUSE, units: [], target: id, on: bval(id, BS_WORKING) & 8 ? 0 : 1 });
  sound.play('order');
});
stopRepairBtn.addEventListener('click', () => {
  const id = controls.selectedBuilding;
  if (id < 0) return;
  sendCommand({ kind: CMD_CANCEL_REPAIR, units: [], target: id });
  sound.play('cancel');
});
$('#bp-close').addEventListener('click', () => controls.selectBuilding(-1));

/** Whether the minimap works: a finished minimap tower and enough power. */
function minimapDark(): string {
  if (amOut()) return ''; // watching the ally
  const tower = placed.some((b) => b.owner === 0 && b.state === B_DONE && BUILDINGS[b.type]!.role === 'radar');
  if (!tower) {
    const name = BUILDINGS.find((t) => t.faction === matchFaction && t.role === 'radar')?.name ?? 'a minimap tower';
    return `Needs a\n${name}`;
  }
  if (playerBuf.length >= PLAYER_STRIDE && playerBuf[3]! > playerBuf[2]!) return 'Low power';
  return '';
}

function drawMinimap(): void {
  if (minimapEl.hidden) return;
  const dark = minimapDark();
  document.body.dataset.minimap = dark ? 'dark' : 'on';
  if (dark) {
    minimap.draw({ dark, buildings: [], units: [], view: [] });
    return;
  }
  const strikes: [number, number, number][] = [];
  for (let o = 0; strikesNow && o < strikesNow.length; o += STRIKE_STRIDE) {
    const n = BUILDINGS[strikesNow[o]!]!.strike!.tiles;
    strikes.push([strikesNow[o + 2]! / SUB - n / 2, strikesNow[o + 3]! / SUB - n / 2, n]);
  }
  const buildings = placed
    .filter((b) => b.state !== B_GONE)
    .map((b) => {
      const t = BUILDINGS[b.type]!;
      // Whose building it is matters more than its faction. White tech buildings are free to take.
      const colour = b.state !== B_DONE ? '#d8d2c0' : t.role === 'tech' ? (looks[b.owner]?.colour ?? '#ffffff') : byColour() ? looks[b.owner]!.colour : FACTIONS[t.faction]!.colour;
      return { tx: b.tx, ty: b.ty, w: t.w, h: t.h, colour };
    });
  const spots: number[][] = looks.map(() => []);
  for (let o = 0; o < next.length; o += UNIT_STRIDE) {
    const f = next[o + U_FLAGS]!;
    if (!(f & FLAG_ALIVE)) continue;
    spots[(f >> FLAG_OWNER_SHIFT) & FLAG_OWNER_MASK]?.push(next[o + U_X]! / SUB, next[o + U_Y]! / SUB);
  }
  const view: number[] = [];
  const w = scene.rig.viewWidth;
  const h = scene.rig.viewHeight;
  for (const [x, y] of [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ] as const) {
    const g = scene.rig.screenToGround(x, y);
    if (g) view.push(g.x, g.z);
  }
  minimap.draw({ dark: '', buildings, units: looks.map((l, p) => ({ colour: l.colour, spots: spots[p]! })), strikes, crates: crateSpots(), view });
}

/** Where the crates lie, in tiles (x, y pairs). */
function crateSpots(): number[] {
  const out: number[] = [];
  for (let o = 0; cratesNow && o < cratesNow.length; o += CRATE_SHOWN) out.push(cratesNow[o]! / SUB, cratesNow[o + 1]! / SUB);
  return out;
}

let minimapPointer = -1;
function minimapLook(e: PointerEvent): void {
  if (minimapDark()) return;
  const [x, y] = minimap.tileAt(e.clientX, e.clientY);
  look(x, y);
  refreshViewLabel();
  drawMinimap();
}
minimapEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  if (paused) return;
  minimapPointer = e.pointerId;
  try {
    minimapEl.setPointerCapture(e.pointerId);
  } catch {
    // Not a live pointer; taps still work.
  }
  minimapLook(e);
});
minimapEl.addEventListener('pointermove', (e) => {
  if (e.pointerId === minimapPointer) minimapLook(e);
});
for (const type of ['pointerup', 'pointercancel'] as const) {
  minimapEl.addEventListener(type, (e) => {
    if (e.pointerId === minimapPointer) minimapPointer = -1;
  });
}

/** Messages for buildings finished, placements refused and new units. */
function matchEvent(ev: Int32Array, e: number, now: number): void {
  const type = ev[e]!;
  if (type === EV_BUILDING_HIT && placed[ev[e + 1]!]?.owner === 0) {
    const spot = { x: ev[e + 3]!, y: ev[e + 4]! };
    controls.attacked(spot, now);
    if (now - lastHitToast >= HIT_TOAST_MS) {
      lastHitToast = now;
      toast('Base under attack');
      sound.play('alert');
      news('attack');
    }
    return;
  }

  if (type === EV_BUILT && ev[e + 3] === 0) {
    toast(`${BUILDINGS[ev[e + 2]!]!.name} is ready`);
    sound.play('ready');
    if (BUILDINGS[ev[e + 2]!]!.role !== 'wall' && BUILDINGS[ev[e + 2]!]!.role !== 'fence') news('built');
  } else if (type === EV_REFUSED) {
    toast(PLACE_MESSAGES[ev[e + 1]!] ?? 'It cannot go there');
    sound.play('cancel');
    news('refused');
  } else if (type === EV_UNIT_READY && ev[e + 3] === 0) {
    toast(`${UNITS[ev[e + 2]!]!.name} ready`);
    news('unit');
  } else if (type === EV_SOLD && ev[e + 3] === 0) {
    toast(`${BUILDINGS[ev[e + 2]!]!.name} sold: +${ev[e + 4]} Scrap`);
    sound.play('sold');
  } else if (type === EV_RESEARCHED && ev[e + 3] === 0) {
    const up = COMBAT.upgrades[ev[e + 1]!]!;
    toast(`${up.name} is ready: ${up.note}`);
    sound.play('ready');
    news('research');
  } else if (type === EV_BURROW && ev[e + 5] === 0 && ev[e + 4] === 2) {
    toast(`${UNITS[typeOf(ev[e + 1]!)]!.name} is up`);
    sound.play('group');
  } else if (type === EV_STRIKE) {
    strikeNews(BUILDINGS[ev[e + 1]!]!, ev[e + 4]!, ev[e + 5]!, { x: ev[e + 2]!, y: ev[e + 3]! }, now);
  } else if (type === EV_CRATE_OPENED) {
    if (ev[e + 4] === 0) {
      const { name, note } = CRATES.kinds[ev[e + 1]!]!;
      toast(`Crate: ${ev[e + 5]! >= 0 ? `a new ${UNITS[ev[e + 5]!]!.name} joins you` : `${name}, ${note}`}`, 4500);
      sound.play('ready', 0.7);
    }
  } else if (type === EV_BRIDGE) {
    toast('A bridge has been destroyed', 4000);
    sound.play('alert');
  } else if (type === EV_HQ_LOST) {
    hqLost(ev[e + 1]!);
  } else if (type === EV_OCCUPIED) {
    occupied(BUILDINGS[ev[e + 2]!]!, ev[e + 3]!, ev[e + 4]!, ev[e + 5] === 1);
  } else if (type === EV_PLAYER_OUT) {
    playerOut(ev[e + 1]!);
  } else if (type === EV_BUILDING_LOST && isOut(ev[e + 3]!)) {
    // The rest of a fallen base: said once, when its HQ fell.
  } else if (type === EV_BUILDING_LOST && ev[e + 3] === 0) {
    toast(`${BUILDINGS[ev[e + 2]!]!.name} destroyed`);
    sound.play('cancel');
    news('lost');
  } else if (type === EV_BUILDING_LOST) {
    toast(`${isFoe(ev[e + 3]!) ? 'Enemy' : "Your ally's"} ${BUILDINGS[ev[e + 2]!]!.name} destroyed`);
    if (isFoe(ev[e + 3]!)) news('cleared');
  }
}

/** Says that a tech building changed hands: `before` held it, `owner` does now (below 0: nobody). `driven`: its Engineer was forced out. */
function occupied(t: (typeof BUILDINGS)[number], owner: number, before: number, driven: boolean): void {
  if (owner === 0) {
    toast(`${t.name} is yours: ${techUse(t)}`, 4000);
    sound.play('ready');
    news('taken');
  } else if (before === 0) {
    toast(driven ? `${t.name} lost: your Engineer was driven out` : `Your Engineer left the ${t.name}`, 4000);
    sound.play(driven ? 'alert' : 'cancel');
    if (driven) news('driven');
  } else if (owner > 0) {
    toast(`${looks.length === 2 && isFoe(owner) ? 'The enemy' : playerName(owner)} took the ${t.name}`, 4000);
  }
}

/** Says what a player's Capstone is doing. Everybody is told. */
function strikeNews(t: (typeof BUILDINGS)[number], player: number, phase: number, at: { x: number; y: number }, now: number): void {
  const own = player === 0;
  const whose = own ? 'Your' : player < looks.length && isFoe(player) && looks.length === 2 ? "The enemy's" : `${playerName(player)}'s`;
  if (phase === STRIKE_CHARGING) {
    if (!own) toast(`${whose} ${t.name} is charging`, 5000);
    if (!own && isFoe(player)) news('charging');
  } else if (phase === STRIKE_READY) {
    toast(`${whose} ${t.strike!.name} is ready`, 5000);
    if (own) news('ready');
  } else if (phase === STRIKE_LAUNCHED) {
    toast(own ? `${t.strike!.name} on its way` : `${whose} ${t.strike!.name} is coming: leave the red square`, 4000);
    // Last alert jumps to where it will hit.
    if (!own) controls.attacked(at, now);
    news(own ? 'launched' : 'incoming');
    sound.play('whoosh', 0.7);
    if (!own) sound.play('siren', 0.8);
  }
  if (phase !== STRIKE_HIT) sound.play(own ? 'ready' : 'alert');
}

/** A player's HQ fell in a match of four: says so, and when it is yours and your ally stands, you watch the rest. */
function playerOut(player: number): void {
  if (player > 0) {
    toast(`${playerName(player)} is out of the match`, 5000);
    if (isFoe(player)) news('out');
    return;
  }
  const ally = looks.findIndex((l, p) => p > 0 && l.side === 0 && !isOut(p));
  if (ally < 0) return; // the match is over
  sound.play('alert');
  startWatching();
  const [hx, hy] = startOf(ally);
  look(hx + 2, hy + 2, scene.rig.options.distances.normal);
}

/** An HQ fell in a match where that doesn't end it for its player. */
function hqLost(player: number): void {
  if (player === 0) {
    toast('Your HQ is gone. You can fight on, but not build', 6000);
    sound.play('alert');
    cardsEl.dataset.key = '';
  } else toast(`${playerName(player)} lost the HQ. Destroy every building to finish them`.replace(isFoe(player) ? '' : '. Destroy every building to finish them', ''), 6000);
}

/** Your HQ is gone and your ally fights on: hides everything that gives orders and shows the Leave button. */
function startWatching(): void {
  watching = true;
  watchEl.hidden = false;
  controls.cancelPlacement(true);
  controls.selectBuilding(-1);
  buildEl.hidden = true;
  econEl.hidden = true;
  refreshPlayUi();
}

/** "Your ally", "Your ally Blue (Civil)" when there are more, or "Red (Chemical)". */
function playerName(player: number): string {
  const l = looks[player]!;
  if (l.name === 'Ally') return 'Your ally';
  return `${l.side === 0 && player > 0 ? 'Your ally ' : ''}${l.name} (${shortName(matchFactions[player]!)})`;
}

/** "Base under attack" is said at most this often (the minimap ping and Last alert still update). */
const HIT_TOAST_MS = 8000;
let lastHitToast = -1e9;

// ---- the end of a match ------------------------------------------------------

const overEl = $('#over');
/** Shown while you watch your ally after your HQ fell. */
const watchEl = $('#watch');
let watching = false;
$('#watch-leave').addEventListener('click', () => matchOver(WINNER_LEFT, Number(document.body.dataset.tick)));
/** The end screen's word for a match you left while your ally fought on. */
const WINNER_LEFT = 99;

function overCell(tag: 'th' | 'td', text: string): HTMLElement {
  const cell = document.createElement(tag);
  cell.textContent = text;
  return cell;
}

/** Shows victory, defeat or a draw once, with the match's numbers; a finished match's save is cleared. */
function matchOver(winner: number, tick: number): void {
  if (overShown || mode !== 'match') return;
  overShown = true;
  if (!isLab()) {
    try {
      storage()?.removeItem(SAVE_KEY);
    } catch {
      // Nothing to clear.
    }
    refreshContinue();
  }
  watchEl.hidden = true;
  const title = winner === 0 ? 'Victory' : winner === WINNER_DRAW ? 'Draw' : winner === WINNER_LEFT ? 'You left the match' : 'Defeat';
  document.body.dataset.winner = String(winner);
  $('#over-title').textContent = title;
  const played = new Set(setup.levels?.slice(1) ?? []);
  const level = played.size === 1 ? LEVELS[[...played][0]! - 1] : undefined;
  $('#over-time').textContent = `${isLab() ? 'Battle lab' : FACTIONS[matchFaction]!.name} · ${playTime(tick)}${level ? ` · ${level.name}` : ''}`;
  const speed = $('#over-speed');
  speed.hidden = !isLab() || !fight.measured;
  if (!speed.hidden) speed.textContent = `${setup === SPEED_TEST ? 'Speed test, 1,000 units: ' : ''}${fight.report()}${leastSharp < 1 ? ` Sharpness went down to ${Math.round(leastSharp * 100)}% to keep up.` : ''}`;
  const p = (side: number, field: number): string => String(playerBuf[side * PLAYER_STRIDE + field] ?? 0);
  const rows: [string, number][] = isLab()
    ? [
        ['Units lost', PS_LOST],
        ['Enemy units destroyed', PS_KILLED],
      ]
    : [
        ['Units built', PS_BUILT],
        ['Units lost', PS_LOST],
        ['Enemy units destroyed', PS_KILLED],
        ['Buildings lost', PS_BLOST],
        ['Enemy buildings destroyed', PS_BKILLED],
      ];
  const table = $('#over-stats');
  table.replaceChildren(
    ...rows.map(([label, field]) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = label;
      tr.append(th, ...looks.map((_, player) => overCell('td', p(player, field))));
      return tr;
    }),
  );
  // Up to four players fit the small sheet.
  $('#over .sheet').classList.toggle('narrow', looks.length <= 4);
  $('#over-players').replaceChildren(
    overCell('th', ''),
    ...looks.map((l, player) => {
      const th = overCell('th', l.name);
      if (looks.length > 2) {
        th.style.color = l.colour;
        const small = document.createElement('small');
        small.textContent = shortName(matchFactions[player]!);
        th.append(small);
      }
      return th;
    }),
  );
  sound.play(winner === 0 ? 'won' : 'defeat');
  sound.mind.calm();
  news(winner === 0 ? 'won' : 'defeat');
  controls.cancelPlacement(true);
  buildEl.hidden = true;
  menuEl.hidden = true;
  mainMenuEl.hidden = true;
  setupEl.hidden = true;
  helpEl.hidden = true;
  overEl.hidden = false;
  setPaused(true);
}

$('#over-again').addEventListener('click', () => {
  overEl.hidden = true;
  if (!isLab()) showLoading(matchFaction);
  startWorld('match', undefined, setup, matchFactions);
  closeOverlays();
});
$('#over-menu').addEventListener('click', () => {
  overEl.hidden = true;
  openOverlay(mainMenuEl);
});
$('#over-look').addEventListener('click', () => {
  // Look around the battlefield; the rules stay stopped.
  overEl.hidden = true;
});

productionBtn.addEventListener('click', () => {
  if (mode !== 'match' || isLab() || amOut()) return;
  controls.cancelPlacement(true);
  if (controls.selectedBuilding >= 0) controls.selectBuilding(-1);
  buildEl.hidden = !buildEl.hidden;
  if (!buildEl.hidden) {
    cardsEl.dataset.key = '';
    refreshCards();
  }
  refreshPlayUi();
});
for (const b of tabButtons) {
  b.addEventListener('click', () => {
    buildTab = b.dataset.tab === 'defense' ? 'defense' : b.dataset.tab === 'units' ? 'units' : 'base';
    refreshCards();
  });
}
$('#place-ok').addEventListener('click', () => {
  sound.unlock();
  controls.confirmPlacement();
});
$('#place-cancel').addEventListener('click', () => controls.cancelPlacement());

const abilityBtn = commandButtons.find((b) => b.dataset.cmd === 'ability')!;

/** The Ability button: what it does for the selection, and how long until it can again. */
function refreshAbility(): void {
  const a = controls.ability();
  const kind = a && controls.selection.length ? controls.selection.map((u) => host.abilityOf!(u)).find((k) => k) : undefined;
  const full = a?.label === 'Surge' ? COMBAT.bank.cooldownTicks : a?.label === 'Strike' ? COMBAT.strikes.chargeTicks : kind === 'charge' ? CHARGE_TICKS : COMBAT[kind || 'digIn'].cooldownTicks;
  const text = !a ? 'Ability' : a.wait > 0 ? `${a.label} ${seconds(a.wait)} s` : a.label;
  setText(abilityBtn, text);
  const off = !a;
  if (abilityBtn.disabled !== off) abilityBtn.disabled = off;
  abilityBtn.classList.toggle('waiting', !!a && !a.ready);
  abilityBtn.style.setProperty('--wait', a && a.wait > 0 ? `${Math.min(100, Math.round((a.wait * 100) / full))}%` : '0%');
  // Carriers with someone in them, among the selection.
  const cars = controls.loaded();
  const riders = cars.reduce((n, u) => n + ((stateOf(u) >> STATE_LOAD_SHIFT) & STATE_LOAD), 0);
  const lifted = cars.reduce((n, u) => n + (stateOf(u) >> STATE_VEHICLES_SHIFT), 0);
  unloadBtn.hidden = cars.length === 0;
  const load = [riders > 0 ? `${riders} ${riders === 1 ? 'soldier' : 'soldiers'}` : '', lifted > 0 ? `${lifted} ${lifted === 1 ? 'vehicle' : 'vehicles'}` : ''];
  setText(unloadBtn, `Unload ${load.filter((s) => s).join(', ')}`);
}
unloadBtn.addEventListener('click', () => controls.getOut());
/** The time between a Demolition Crew's charges. */
const CHARGE_TICKS = Math.max(...UNITS.filter((u) => u.ability === 'charge').map((u) => WEAPONS[u.weapon]!.reload));

function refreshViewLabel(): void {
  viewLabel.textContent = scene.rig.viewSize;
}

function refreshPlayUi(): void {
  const m = controls.mode;
  for (const b of commandButtons) {
    const name = b.dataset.cmd!;
    b.classList.toggle('lit', m === name);
    b.setAttribute('aria-pressed', String(m === name));
  }
  refreshAbility();
  const q = controls.queue;
  scene.setQueue(q.map((p) => ({ x: p.x / SUB, z: p.y / SUB })));
  const n = controls.selection.length;
  selectionInfo.textContent =
    controls.placement
      ? ''
      : mode === 'stress'
      ? 'Stress test: the computer plays both sides'
      : m === 'ability'
        ? `${n} selected · tap a spot, hold to cancel`
      : m === 'queue'
        ? `${n} selected · ${q.length} stops queued`
        : m
          ? `${n} selected · tap to give the order, hold to cancel`
          : n
            ? `${n} selected`
            : '';
  document.body.dataset.selected = String(n);
  for (const b of groupButtons) {
    const g = Number(b.dataset.group);
    const size = controls.groupSize(g);
    b.classList.toggle('has-units', size > 0);
    b.classList.toggle('selected', controls.groupSelected(g));
    b.innerHTML = `${g + 1}${size ? `<small>${size}</small>` : ''}`;
  }
  const placing = controls.placement;
  sideCommands.hidden = !settings.commands || placing !== null || watching;
  placeBar.hidden = placing === null;
  if (placing) {
    const t = BUILDINGS[placing.type]!;
    setText($('#place-ok'), placing.strike === undefined ? 'Place' : 'Strike');
    if (placing.strike !== undefined) {
      placeText.textContent = `${t.strike!.name}: ${t.strike!.tiles} x ${t.strike!.tiles} tiles, ${t.strike!.note}. Hurts your own too.`;
      placeBar.classList.remove('bad');
    } else if (placing.wall) {
      const n = placing.fits?.filter((f) => f).length ?? 0;
      const all = placing.fits?.length ?? 0;
      const why = canPlace(placeWorld, 0, matchFaction, placing.type, placing.tx, placing.ty);
      placeText.textContent =
        n > 0
          ? `${t.name}: ${n} ${t.role === 'fence' ? (n === 1 ? 'pylon' : 'pylons') : n === 1 ? 'segment' : 'segments'}, ${n * t.cost} Scrap${n < all ? ` (${all - n} red ones left out)` : ''}`
          : `${t.name}: ${PLACE_MESSAGES[why] ?? 'cannot go here'}`;
      placeBar.classList.toggle('bad', n === 0);
    } else {
      const why = canPlace(placeWorld, 0, matchFaction, placing.type, placing.tx, placing.ty);
      placeText.textContent = why === PLACE_OK ? `${t.name}: fits here${purpose(t)}` : `${t.name}: ${PLACE_MESSAGES[why] ?? 'cannot go here'}`;
      placeBar.classList.toggle('bad', why !== PLACE_OK);
    }
  }
  productionBtn.disabled = mode !== 'match' || isLab() || watching;
  productionBtn.hidden = isLab();
  productionBtn.setAttribute('aria-pressed', String(!buildEl.hidden));
  groupsEl.hidden = !settings.groups;
  $('#commands-btn').setAttribute('aria-pressed', String(settings.commands));
  $('#groups-btn').setAttribute('aria-pressed', String(settings.groups));
  $('#fps-btn').setAttribute('aria-pressed', String(settings.fps30));
  $('#hud-btn').setAttribute('aria-pressed', String(settings.hud));
  refreshViewLabel();
}

for (const b of commandButtons) {
  b.addEventListener('click', () => {
    sound.unlock();
    controls.button(b.dataset.cmd!, performance.now());
  });
}

// Group numbers: hold to save (a ring fills), tap to select, tap twice to jump.
for (const b of groupButtons) {
  const g = Number(b.dataset.group);
  let downAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let held = false;
  let lastTap = -1e9;
  const stopRing = (): void => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    b.style.setProperty('--p', '0');
  };
  const fill = (): void => {
    b.style.setProperty('--p', Math.min(1, (performance.now() - downAt) / GROUP_HOLD_MS).toFixed(3));
    frame = requestAnimationFrame(fill);
  };
  b.addEventListener('pointerdown', (e) => {
    sound.unlock();
    e.preventDefault();
    try {
      b.setPointerCapture(e.pointerId);
    } catch {
      // Not a live pointer (some browsers); the hold still works.
    }
    downAt = performance.now();
    held = false;
    frame = requestAnimationFrame(fill);
    timer = setTimeout(() => {
      held = true;
      stopRing();
      controls.assignGroup(g);
    }, GROUP_HOLD_MS);
  });
  b.addEventListener('pointerup', () => {
    stopRing();
    if (held) return;
    const now = performance.now();
    controls.selectGroup(g);
    if (now - lastTap <= GROUP_DOUBLE_MS) {
      controls.jumpToGroup(g);
      lastTap = -1e9;
    } else {
      lastTap = now;
    }
  });
  b.addEventListener('pointercancel', stopRing);
  b.addEventListener('pointerleave', () => {
    if (!held) stopRing();
  });
}

function closeOverlays(): void {
  menuEl.hidden = true;
  mainMenuEl.hidden = true;
  setupEl.hidden = true;
  closeDropdown();
  helpEl.hidden = true;
  labEl.hidden = true;
  // A finished match stays stopped behind its menus.
  setPaused(overShown);
}

function openOverlay(el: HTMLElement): void {
  if (el === mainMenuEl) refreshContinue();
  menuEl.hidden = el !== menuEl;
  mainMenuEl.hidden = el !== mainMenuEl;
  setupEl.hidden = el !== setupEl;
  closeDropdown();
  helpEl.hidden = el !== helpEl;
  labEl.hidden = el !== labEl;
  handleGestures(recognizer.reset());
  setPaused(true);
}

/** The measurements on the battlefield, and the test's buttons in the menu. */
function showStress(on: boolean): void {
  hudEl.hidden = !on;
  $('#controls').hidden = !on;
}

function setHud(on: boolean): void {
  settings.hud = on;
  showStress(on);
  saveSettings();
  refreshPlayUi();
}

$('#main-menu-btn').addEventListener('click', () => (mainMenuEl.hidden ? openOverlay(mainMenuEl) : closeOverlays()));
$('#menu-btn').addEventListener('click', () => (menuEl.hidden ? openOverlay(menuEl) : closeOverlays()));
$('#help-btn').addEventListener('click', () => (helpEl.hidden ? openOverlay(helpEl) : closeOverlays()));
$('#help-close').addEventListener('click', closeOverlays);
const topicButtons = [...helpEl.querySelectorAll<HTMLButtonElement>('[data-topic]')];
for (const b of topicButtons) {
  b.addEventListener('click', () => {
    for (const o of topicButtons) o.setAttribute('aria-selected', String(o === b));
    for (const rows of helpEl.querySelectorAll<HTMLElement>('[data-about]')) rows.hidden = rows.dataset.about !== b.dataset.topic;
    helpEl.querySelector('.help-text')!.scrollTop = 0;
  });
}
$('#resume-btn').addEventListener('click', closeOverlays);
$('#mm-resume').addEventListener('click', closeOverlays);
for (const b of document.querySelectorAll<HTMLButtonElement>('#mm-continue, #mm-start, #mm-new, #mm-lab')) {
  // Once a game is chosen, Resume means that game.
  b.addEventListener('click', () => ($('#mm-resume').hidden = false));
}
$('#restart-btn').addEventListener('click', () => {
  if (run.running) run.end('stopped');
  if (mode === 'match') {
    if (!isLab()) showLoading(matchFaction);
    startWorld('match', undefined, setup, matchFactions);
  } else startWorld(mode === 'stress' ? 'play' : mode);
  closeOverlays();
});
$('#mm-continue').addEventListener('click', continueMatch);
$('#mm-save').addEventListener('click', () => requestSave('menu'));
$('#mm-version').textContent = `Version ${__APP_VERSION__}`;
$('#mm-new').addEventListener('click', () => {
  if (run.running) run.end('stopped');
  startWorld('play');
  closeOverlays();
});
$('#mm-skirmish').addEventListener('click', () => openOverlay(setupEl));
$('#su-back').addEventListener('click', () => openOverlay(mainMenuEl));
$('#mm-start').addEventListener('click', () => {
  if (run.running) run.end('stopped');
  const { setup: chosen, factions } = matchOf(skirmish);
  showLoading(factions[0]!);
  startWorld('match', undefined, chosen, factions);
  closeOverlays();
});

/** A faction's colour for the interface: its own, light enough to read on the dark panels. */
function uiColour(f: number): string {
  return `color-mix(in oklab, ${FACTIONS[f]!.colour} ${f === FACTION_MECHANICAL ? 72 : 100}%, #fff)`;
}

/** A row of buttons, one for each faction. */
function factionButtons(row: HTMLElement, name: string, chosen: () => number, choose: (f: number) => void): () => void {
  const buttons = FACTIONS.map((_, f) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset[name] = String(f);
    b.textContent = shortName(f);
    b.classList.add('faction');
    b.style.setProperty('--who', uiColour(f));
    setIcon(b, FACTIONS[f]!.id);
    b.addEventListener('click', () => {
      choose(f);
      refresh();
    });
    return b;
  });
  const refresh = (): void => buttons.forEach((b, f) => b.setAttribute('aria-pressed', String(chosen() === f)));
  row.replaceChildren(...buttons);
  refresh();
  return refresh;
}

/** The open ground and every map with terrain. */
function labMaps(): number[] {
  return [MAP_OPEN, ...matchMaps()];
}

/** A row of buttons, one for each of `list` (indexes in MAPS). */
function mapButtons(row: HTMLElement, list: readonly number[], chosen: () => number, choose: (k: number) => void): () => void {
  const buttons = list.map((k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.map = String(k);
    const ground = document.createElement('canvas');
    ground.className = 'ground';
    paintGround(MAPS[k]!, ground);
    b.append(ground, MAPS[k]!.name);
    b.addEventListener('click', () => {
      choose(k);
      refresh();
    });
    return b;
  });
  const refresh = (): void => buttons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.map) === chosen())));
  row.replaceChildren(...buttons);
  refresh();
  return refresh;
}

setupScreen(setupEl, skirmish, uiColour, () => {
  settings.faction = skirmish.rows[0]!.faction;
  saveSettings();
});

// ---- Battle lab -----------------------------------------------------------------

const labEl = $('#lab');
const LAB_KEY = 'ec-lab';
interface LabChoice {
  factions: [number, number];
  map: number;
  attack: boolean;
  fog: boolean;
  /** Counts by unit catalog id, each side. */
  counts: [Record<string, number>, Record<string, number>];
}
const lab: LabChoice = { factions: [0, 1], map: MAP_OPEN, attack: true, fog: false, counts: [{}, {}] };
try {
  Object.assign(lab, JSON.parse(storage()?.getItem(LAB_KEY) ?? '{}') as Partial<LabChoice>);
} catch {
  // Defaults.
}
if (!MAPS[lab.map]) lab.map = MAP_OPEN;
lab.factions = lab.factions.map((f, side) => (FACTIONS[f] ? f : side)) as [number, number];
const refreshLabMaps = mapButtons($('#lab-maps'), labMaps(), () => lab.map, (k) => {
  lab.map = k;
  for (let side = 0; side < 2; side++) fitArmy(side);
  refreshLab();
});
const refreshLabFactions = [0, 1].map((side) =>
  factionButtons($(`#lab-faction-${side}`), 'labFaction', () => lab.factions[side]!, (f) => {
    lab.factions[side] = f;
    refreshLab();
  }),
);
// The first time: ten of each side's first fighter, so Start works straight away.
for (let side = 0; side < 2; side++) {
  if (Object.keys(lab.counts[side]!).length === 0) {
    const first = UNITS.find((u) => u.faction === lab.factions[side] && u.weapon >= 0 && u.role === 'tank');
    if (first) lab.counts[side]![first.id] = 10;
  }
}

/** The units a side can field in the lab (no harvesters). */
function labUnits(faction: number): number[] {
  return UNITS.filter((u) => u.faction === faction && u.role !== 'harvester').map((u) => u.index);
}

function labTotal(side: number): number {
  return labUnits(lab.factions[side]!).reduce((n, u) => n + (lab.counts[side]![UNITS[u]!.id] ?? 0), 0);
}

/** Takes units out of an army that is larger than the map holds, from the end of its list. */
function fitArmy(side: number): void {
  let over = labTotal(side) - labCap();
  for (const u of labUnits(lab.factions[side]!).reverse()) {
    if (over <= 0) return;
    const counts = lab.counts[side]!;
    const id = UNITS[u]!.id;
    const out = Math.min(over, counts[id] ?? 0);
    counts[id] = (counts[id] ?? 0) - out;
    over -= out;
  }
}

/** The most units a side can have on the chosen map. */
function labCap(): number {
  return labCapOf(MAPS[lab.map]!);
}

function refreshLab(): void {
  for (const refresh of refreshLabFactions) refresh();
  refreshLabMaps();
  for (const b of labEl.querySelectorAll<HTMLButtonElement>('[data-lab-attack]')) {
    b.setAttribute('aria-pressed', String((b.dataset.labAttack === '1') === lab.attack));
  }
  for (const b of labEl.querySelectorAll<HTMLButtonElement>('[data-lab-fog]')) {
    b.setAttribute('aria-pressed', String((b.dataset.labFog === '1') === lab.fog));
  }
  for (let side = 0; side < 2; side++) {
    const list = $(`#lab-army-${side}`);
    list.replaceChildren(
      ...labUnits(lab.factions[side]!).map((u) => {
        const t = UNITS[u]!;
        const row = document.createElement('div');
        row.className = 'lab-row';
        const name = document.createElement('span');
        name.textContent = t.name;
        const count = document.createElement('strong');
        count.textContent = String(lab.counts[side]![t.id] ?? 0);
        row.dataset.unit = t.id;
        row.classList.toggle('none', !lab.counts[side]![t.id]);
        const step = (d: number): HTMLButtonElement => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = d > 0 ? `+${d}` : `${d}`;
          b.addEventListener('click', () => {
            const now = lab.counts[side]![t.id] ?? 0;
            const room = labCap() - labTotal(side);
            lab.counts[side]![t.id] = Math.max(0, now + Math.min(d, room));
            refreshLab();
          });
          return b;
        };
        row.append(pictureOf('unit', u), name, step(-5), step(-1), count, step(1), step(5));
        return row;
      }),
    );
    $(`#lab-total-${side}`).textContent = `${labTotal(side)} / ${labCap()}`;
  }
  ($('#lab-start') as HTMLButtonElement).disabled = labTotal(0) === 0 || labTotal(1) === 0;
  try {
    storage()?.setItem(LAB_KEY, JSON.stringify(lab));
  } catch {
    // Not kept; fine.
  }
}

labEl.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.labAttack) {
    lab.attack = b.dataset.labAttack === '1';
  } else if (b.dataset.labFog) {
    lab.fog = b.dataset.labFog === '1';
  } else {
    return;
  }
  refreshLab();
});
$('#mm-lab').addEventListener('click', () => {
  refreshLab();
  openOverlay(labEl);
});
$('#lab-back').addEventListener('click', () => openOverlay(mainMenuEl));
$('#lab-start').addEventListener('click', () => {
  const armies: [[number, number][], [number, number][]] = [[], []];
  for (let side = 0; side < 2; side++) {
    for (const u of labUnits(lab.factions[side]!)) {
      const n = lab.counts[side]![UNITS[u]!.id] ?? 0;
      if (n > 0) armies[side]!.push([u, n]);
    }
  }
  if (run.running) run.end('stopped');
  $('#mm-resume').hidden = false;
  startWorld('match', undefined, { kind: 'lab', map: lab.map, opponent: lab.attack ? 1 : 0, armies, fog: lab.fog ? 1 : 0 }, [lab.factions[0], lab.factions[1]]);
  closeOverlays();
});

$('#lab-speed').addEventListener('click', () => {
  if (run.running) run.end('stopped');
  $('#mm-resume').hidden = false;
  startWorld('match', undefined, SPEED_TEST, SPEED_TEST_FACTIONS);
  closeOverlays();
});

$('#view-btn').addEventListener('click', () => {
  viewLabel.textContent = scene.rig.nextViewSize();
});
$('#groups-btn').addEventListener('click', () => {
  settings.groups = !settings.groups;
  saveSettings();
  refreshPlayUi();
});
$('#commands-btn').addEventListener('click', () => {
  settings.commands = !settings.commands;
  saveSettings();
  refreshPlayUi();
});
$('#fps-btn').addEventListener('click', () => {
  settings.fps30 = !settings.fps30;
  saveSettings();
  refreshPlayUi();
});
$('#hud-btn').addEventListener('click', () => setHud(!settings.hud));
showStress(settings.hud);

// Hook for the browser tests: where units are drawn and what they are doing.
// Positions here are page (client) points, as pointer events use.
(window as unknown as { __ec: unknown }).__ec = {
  unitScreen(u: number) {
    const p = unitScreen(u);
    return p ? [p[0] + viewLeft, p[1] + viewTop] : null;
  },
  mine: () => host.allMine(),
  sound: () => sound.state,
  onScreen: () => host.mineOnScreen(),
  enemiesOnScreen() {
    const out: number[] = [];
    for (let u = 0; u < scene.unitCount; u++) if (!isMine(u) && unitScreen(u)) out.push(u);
    return out;
  },
  selection: () => [...controls.selection],
  order: (u: number) => next[u * UNIT_STRIDE + U_ORDER] ?? -1,
  ground: (sx: number, sy: number) => host.ground(sx - viewLeft, sy - viewTop),
  camera: () => ({ x: scene.rig.focusX, z: scene.rig.focusZ, distance: scene.rig.distance, view: scene.rig.viewSize }),
  /** Looks at a spot at once: tiles and camera distance. */
  look,
  groups: () => Array.from({ length: GROUP_COUNT }, (_, g) => controls.groupSize(g)),
  mode: () => controls.mode,
  worldMode: () => mode,
  /** The player's buildings: [catalog id, state] each. */
  buildings: () => placed.filter((b) => b.owner === 0).map((b) => [BUILDINGS[b.type]!.id, b.state]),
  placement: () => controls.placement,
  /** Page point of a ground tile's centre. */
  tileScreen(tx: number, ty: number) {
    scene.rig.project(tx + 0.5, scene.heightAt(tx + 0.5, ty + 0.5), ty + 0.5, proj);
    return [proj[0]! + viewLeft, proj[1]! + viewTop];
  },
  scrap: () => (playerBuf.length ? playerBuf[1]! : -1),
  unitType: (id: string) => UNITS.findIndex((u) => u.id === id),
  factions: () => FACTIONS.map((f) => f.id),
  fields: () => Array.from({ length: fieldBuf.length / FIELD_STRIDE }, (_, f) => fieldBuf[f * FIELD_STRIDE + 3]!),
  /** The player's buildings: [id, catalog id, state, HP, queue length, centre tile x, centre tile y]. */
  buildingList: () =>
    placed.flatMap((b, id) => {
      if (b.owner !== 0) return [];
      const t = BUILDINGS[b.type]!;
      return [[id, t.id, b.state, bval(id, BS_HP), bval(id, BS_QUEUE_LEN), b.tx + (t.w >> 1), b.ty + (t.h >> 1)]];
    }),
  selectedBuilding: () => controls.selectedBuilding,
  rally: (id: number) => [bval(id, BS_RALLY_X), bval(id, BS_RALLY_Y)],
  /** The player's units by role. */
  unitRoles() {
    const out: Record<string, number> = {};
    for (const u of host.allMine()) {
      const r = UNITS[typeOf(u)]?.role ?? 'tank';
      out[r] = (out[r] ?? 0) + 1;
    }
    return out;
  },
  /** Side `owner`'s buildings: [id, catalog id, state, HP, centre tile x, centre tile y]. */
  buildingsOf: (owner: number) =>
    placed.flatMap((b, id) => {
      if (b.owner !== owner || b.state === B_GONE) return [];
      const t = BUILDINGS[b.type]!;
      return [[id, t.id, b.state, bval(id, BS_HP), b.tx + (t.w >> 1), b.ty + (t.h >> 1)]];
    }),
  /** What the selection was told to attack, as marked in red, and the buildings it is going into, in blue: [buildings, units, buildings entered]. */
  targets: () => scene.targets,
  /** The range circle while placing a defense: centre x, y and radius in tiles, or null. */
  /** Also the circle of a selected repair building. */
  placingRange: () => scene.placingRange,
  unitBars: () => scene.unitBars,
  /** The fog on a tile as the player sees it (0 never seen, 1 seen before, 2 in sight); always 2 without fog. */
  fogAt: (tx: number, ty: number) => (fogBuf.length ? fogBuf[ty * map.width + tx]! : FOG_CLEAR),
  /** A unit's STATE_ bits (rank, dug in, Overdrive, inside, mending). */
  state: (u: number) => stateOf(u),
  inside: (id: number) => bval(id, BS_INSIDE),
  /** Soldiers in unit u. */
  aboard: (u: number) => (stateOf(u) >> STATE_LOAD_SHIFT) & STATE_LOAD,
  /** Tiles with gas drawn on them. */
  gasTiles: () => scene.gasShown,
  /** Capstone strikes marked on the ground, with one being aimed. */
  strikes: () => scene.strikesShown,
  /** Crates drawn. */
  crates: () => scene.cratesShown,
  /** Wrecks drawn. */
  wrecks: () => scene.wrecksShown,
  isLab: () => isLab(),
  overShown: () => overShown,
  /** Saves the match now, as the autosave does. */
  save: () => requestSave('test'),
  /** Sends a rules command directly (browser tests set up a base faster this way). */
  command: (c: Command) => sendCommand(c),
};

// ---- page-level touch rules ---------------------------------------------------

// Stop iPadOS from treating game gestures as page zoom or scroll.
for (const type of ['gesturestart', 'gesturechange', 'dblclick'] as const) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener(
  'touchmove',
  (e) => {
    // The results text and help may scroll; nothing else does.
    if (!(e.target instanceof Element && e.target.closest('#results pre, .help-text, .sheet, #cards, #bpanel'))) e.preventDefault();
  },
  { passive: false },
);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(message: string, ms = 3000): void {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

enableOffline((message) => {
  // Not over a message that is still being read.
  loadingScreen.then(() => {
    if (!toastEl.classList.contains('show')) toast(message);
  });
  document.body.dataset.offlineReady = 'true';
});

startWorld(mode);
refreshButtons();
refreshContinue();
// The app opens on the main menu. The match behind it is only for show, unless it was opened with `?quick`.
if (mode === 'match' && (!quick || readSave())) {
  saveAllowed = false;
  $('#mm-resume').hidden = true;
  openOverlay(mainMenuEl);
}
waitBehindLoading();
if (mode === 'match' && outdatedSave()) {
  loadingScreen.then(() => toast('Your saved match is from an older version, before hills came to the maps, and cannot be continued.', 9000));
}
