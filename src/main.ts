import './style.css';
import { BattleScene, MAX_UNITS } from './render/scene';
import { Controls, GROUP_COUNT, type ControlsHost, type Spot } from './ui/controls';
import { GestureRecognizer, type GestureEvent } from './ui/gestures/recognizer';
import { Sound } from './ui/sound';
import { CONFIG } from './sim/config';
import { EV_ATTACKED, EVENT_STRIDE, FLAG_ALIVE, FLAG_TEAM, U_FLAGS, U_ORDER, U_X, U_Y, UNIT_STRIDE, type WorldMode } from './sim/world';
import { Hud } from './ui/hud';
import { enableOffline } from './ui/offline';
import { PerfMonitor } from './ui/perf';
import { StressRun, clock, formatReport, judge } from './ui/stress-run';
import type { RunRecord } from './ui/stress-run';
import { TICK_MS } from './sim/protocol';
import type { FromWorker, ToWorker, VerifyRequest, VerifyResult } from './sim/protocol';

/**
 * Phase 2: the player commands the orange tanks by touch while the blue
 * tanks fight as in Phase 1. The Phase 1 stress test (computer plays both
 * sides, panel measures fps, rules time and memory) is in the Menu.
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
  /** Battery saver: draw every other frame. */
  fps30: boolean;
  /** Show the measurement panel during play. */
  hud: boolean;
  commands: boolean;
  groups: boolean;
}

const params = new URLSearchParams(location.search);
const settings: Settings = { units: 300, scale: 2, shadows: true, fps30: false, hud: false, commands: true, groups: false };
try {
  Object.assign(settings, JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>);
} catch {
  // Ignore damaged settings.
}
if (params.has('units')) settings.units = Number(params.get('units')) || 0;
settings.units = Math.max(0, Math.min(MAX_UNITS, Math.round(settings.units)));
settings.scale = settings.scale === 1.5 ? 1.5 : 2;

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

/** True when opened from the Home Screen icon rather than a Safari tab. */
const homeScreen =
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
if (homeScreen) document.documentElement.classList.add('home-screen');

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
const hud = new Hud($('#hud'));
const perf = new PerfMonitor();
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
  if (msg.run !== runNumber) return; // from before a restart
  const now = performance.now();
  prev = next;
  next = msg.units;
  unitCount = msg.unitCount;
  lastSnapshotAt = now;
  scene.addEvents(msg.events, now);
  // Every rules update, so a tank that dies (and later comes back) is never missed.
  controls.prune();
  for (let e = 0; e < msg.events.length; e += EVENT_STRIDE) {
    if (msg.events[e] === EV_ATTACKED) controls.attacked({ x: msg.events[e + 2]!, y: msg.events[e + 3]! }, now);
  }
  perf.step(msg.stepMs);
  hud.units = msg.unitCount;
  hud.tick = msg.tick;
  hud.checksum = msg.checksum;
  hud.shells = msg.shells;
  document.body.dataset.tick = String(msg.tick);
};

let mode: WorldMode = 'play';
let paused = false;

function startWorld(newMode: WorldMode = 'play'): void {
  runNumber++;
  mode = newMode;
  prev = new Int32Array(0);
  next = new Int32Array(0);
  unitCount = 0;
  scene.reset();
  controls.reset();
  recognizer.reset();
  hideGestureMarks();
  const start: ToWorker = { type: 'start', seed: SEED, unitCount: settings.units, mode };
  worker.postMessage(start);
  paused = false;
  document.body.dataset.mode = mode;
  document.body.dataset.paused = 'false';
  if (mode === 'play') scene.rig.jumpTo(homeSpot().x / SUB, homeSpot().y / SUB, scene.rig.options.distances.normal);
  else scene.rig.jumpTo(CONFIG.map.tiles / 2, CONFIG.map.tiles / 2, scene.rig.options.distances.wide);
  // Restarting from the Menu keeps the battle paused until the Menu closes.
  if (!menuEl.hidden || !mainMenuEl.hidden || !helpEl.hidden) setPaused(true);
  refreshPlayUi();
}

function setPaused(on: boolean): void {
  // The stress test must keep running while its menu is open.
  const want = on && !run.running;
  if (want === paused) return;
  paused = want;
  worker.postMessage({ type: 'pause', paused } satisfies ToWorker);
  document.body.dataset.paused = String(paused);
}

// ---- picking and the controls host ------------------------------------------

const proj = new Float64Array(3);
/** Screen position of unit u as last drawn, or null when off screen or not drawn. */
function unitScreen(u: number): [number, number] | null {
  if (!(scene.drawFlags[u]! & FLAG_ALIVE)) return null;
  scene.rig.project(scene.drawX[u]!, 0.5, scene.drawZ[u]!, proj);
  const w = scene.rig.viewWidth;
  const h = scene.rig.viewHeight;
  if (!proj[2] || proj[0]! < 0 || proj[1]! < 0 || proj[0]! > w || proj[1]! > h) return null;
  return [proj[0]!, proj[1]!];
}

function isMine(u: number): boolean {
  const f = scene.drawFlags[u]!;
  return mode === 'play' && (f & FLAG_ALIVE) !== 0 && (f & FLAG_TEAM) === 0;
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

function homeSpot(): Spot {
  const [x, y, w, h] = CONFIG.map.spawns[0];
  return { x: (x + w / 2) * SUB, y: (y + h / 2) * SUB };
}

const sound = new Sound();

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
    const g = scene.rig.screenToGround(sx, sy);
    if (!g) return null;
    const max = CONFIG.map.tiles * SUB - 1;
    return {
      x: Math.max(0, Math.min(max, Math.round(g.x * SUB))),
      y: Math.max(0, Math.min(max, Math.round(g.z * SUB))),
    };
  },
  isMine,
  // From the latest rules update rather than the drawing, which can skip frames.
  isAlive: (u) => ((next[u * UNIT_STRIDE + U_FLAGS] ?? 0) & FLAG_ALIVE) !== 0,
  typeOf: () => 0,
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
  lookAt: (s) => scene.rig.glideTo(s.x / SUB, s.y / SUB),
  send(command) {
    worker.postMessage({ type: 'command', command } satisfies ToWorker);
  },
  marker: (s, kind) => scene.addMarker(s.x / SUB, s.y / SUB, kind, performance.now()),
  say: (text) => toast(text),
  sound: (kind) => sound.play(kind),
};

const controls = new Controls(host);
const recognizer = new GestureRecognizer();
controls.onChange = () => refreshPlayUi();

perf.onSample((sample) => {
  hud.update(sample, perf.recent);
  run.addSample(sample);
});

let lastFrame = performance.now();
let skip = false;
function loop(now: number): void {
  requestAnimationFrame(loop);
  // Battery saver: draw every other screen refresh (30 fps on a 60 Hz iPad).
  skip = settings.fps30 && !run.running ? !skip : false;
  if (skip) return;
  handleGestures(recognizer.update(now));
  controls.prune();
  syncSelection();
  scene.rig.update(now - lastFrame);
  lastFrame = now;
  const t = paused ? 1 : Math.min((now - lastSnapshotAt) / TICK_MS, 1);
  scene.updateUnits(prev, next, unitCount, t, now);
  scene.render();
  perf.frame(now, () => scene.stats());
}
requestAnimationFrame(loop);

// ---- buttons ---------------------------------------------------------------

const unitButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-units]')];
const scaleButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-scale]')];
const shadowButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-shadows]')];

function refreshButtons(): void {
  for (const b of unitButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.units) === settings.units));
  for (const b of scaleButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.scale) === settings.scale));
  for (const b of shadowButtons) b.setAttribute('aria-pressed', String((b.dataset.shadows === 'on') === settings.shadows));
  const busy = run.running;
  for (const b of [...unitButtons, ...scaleButtons, ...shadowButtons, repeatBtn, lastBtn]) b.disabled = busy;
  runBtn.textContent = busy ? 'Stop test' : runLabel;
  runBtn.classList.toggle('primary', !busy);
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

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Leaving the app pauses drawing, so the run can't be judged fairly.
    if (run.running) run.end('left');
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
        boxEl.hidden = false;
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

// ---- side buttons, command bar, groups and menus ------------------------------

const sideCommands = $('#commands');
const groupsEl = $('#groups');
const commandButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-cmd]')];
const groupButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-group]')];
const selectionInfo = $('#selection-info');
const viewLabel = $('#view-label');
const menuEl = $('#menu');
const mainMenuEl = $('#main-menu');
const helpEl = $('#help');
const hudEl = $('#hud');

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
  const q = controls.queue;
  scene.setQueue(q.map((p) => ({ x: p.x / SUB, z: p.y / SUB })));
  const n = controls.selection.length;
  selectionInfo.textContent =
    mode === 'stress'
      ? 'Stress test: the computer plays both sides'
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
  sideCommands.hidden = !settings.commands;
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
  helpEl.hidden = true;
  setPaused(false);
}

function openOverlay(el: HTMLElement): void {
  menuEl.hidden = el !== menuEl;
  mainMenuEl.hidden = el !== mainMenuEl;
  helpEl.hidden = el !== helpEl;
  handleGestures(recognizer.reset());
  setPaused(true);
}

function setHud(on: boolean): void {
  settings.hud = on;
  hudEl.hidden = !on;
  saveSettings();
  refreshPlayUi();
}

$('#main-menu-btn').addEventListener('click', () => (mainMenuEl.hidden ? openOverlay(mainMenuEl) : closeOverlays()));
$('#menu-btn').addEventListener('click', () => (menuEl.hidden ? openOverlay(menuEl) : closeOverlays()));
$('#help-btn').addEventListener('click', () => (helpEl.hidden ? openOverlay(helpEl) : closeOverlays()));
$('#help-close').addEventListener('click', closeOverlays);
$('#resume-btn').addEventListener('click', closeOverlays);
$('#mm-resume').addEventListener('click', closeOverlays);
$('#restart-btn').addEventListener('click', () => {
  if (run.running) run.end('stopped');
  startWorld('play');
  closeOverlays();
});
$('#mm-new').addEventListener('click', () => {
  if (run.running) run.end('stopped');
  startWorld('play');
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
hudEl.hidden = !settings.hud;

// Hook for the browser tests: where units are drawn and what they are doing.
// Positions here are page (client) points, as pointer events use.
(window as unknown as { __ec: unknown }).__ec = {
  unitScreen(u: number) {
    const p = unitScreen(u);
    return p ? [p[0] + viewLeft, p[1] + viewTop] : null;
  },
  mine: () => host.allMine(),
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
  groups: () => Array.from({ length: GROUP_COUNT }, (_, g) => controls.groupSize(g)),
  mode: () => controls.mode,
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
    if (!(e.target instanceof Element && e.target.closest('#results pre, .help-text, .sheet'))) e.preventDefault();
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
  toast(message);
  document.body.dataset.offlineReady = 'true';
});

startWorld('play');
refreshButtons();
