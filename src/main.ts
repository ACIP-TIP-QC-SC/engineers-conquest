import './style.css';
import { BattleScene, MAX_UNITS } from './render/scene';
import { Hud } from './ui/hud';
import { enableOffline } from './ui/offline';
import { PerfMonitor } from './ui/perf';
import { StressRun, clock, formatReport, judge } from './ui/stress-run';
import type { RunRecord } from './ui/stress-run';
import { TICK_MS } from './sim/protocol';
import type { FromWorker, ToWorker, VerifyRequest, VerifyResult } from './sim/protocol';

/**
 * Phase 1 stress test: tanks fight on one map while the panel measures fps,
 * rules time, draw calls, triangles and memory. "Start test" runs the
 * 15-minute check and reports pass or fail against the derated limits.
 */

const SEED = 20261221;
const REPEAT_TICKS = 900; // one minute of play
const SETTINGS_KEY = 'ec-settings';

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
}

const params = new URLSearchParams(location.search);
const settings: Settings = { units: 300, scale: 2, shadows: true };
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

function fit(): void {
  // Size the drawing to the canvas as laid out, which includes the Home indicator area.
  const rect = canvas.getBoundingClientRect();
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
  perf.step(msg.stepMs);
  hud.units = msg.unitCount;
  hud.tick = msg.tick;
  hud.checksum = msg.checksum;
  hud.shells = msg.shells;
  document.body.dataset.tick = String(msg.tick);
};

function startWorld(): void {
  runNumber++;
  prev = new Int32Array(0);
  next = new Int32Array(0);
  unitCount = 0;
  scene.reset();
  const start: ToWorker = { type: 'start', seed: SEED, unitCount: settings.units, mode: 'stress' };
  worker.postMessage(start);
}
startWorld();

perf.onSample((sample) => {
  hud.update(sample, perf.recent);
  run.addSample(sample);
});

function loop(now: number): void {
  const t = Math.min((now - lastSnapshotAt) / TICK_MS, 1);
  scene.updateUnits(prev, next, unitCount, t, now);
  scene.render();
  perf.frame(now, () => scene.stats());
  requestAnimationFrame(loop);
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
    startWorld();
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
  startWorld();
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
  } else {
    perf.restartWindow();
    const unseen = run.recoverUnseen();
    if (unseen) showResults(unseen);
  }
});

// Show results the owner hasn't seen, such as a run cut short by a crash or by leaving the app.
const unseen = run.recoverUnseen();
if (unseen) showResults(unseen);

refreshButtons();

// ---- touch ------------------------------------------------------------------

// Stop iPadOS from treating game gestures as page zoom or scroll.
for (const type of ['gesturestart', 'gesturechange', 'dblclick'] as const) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener(
  'touchmove',
  (e) => {
    // The results text may scroll; nothing else does.
    if (!(e.target instanceof Element && e.target.closest('#results pre'))) e.preventDefault();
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
