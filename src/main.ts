import './style.css';
import { BattleScene } from './render/scene';
import { Hud } from './ui/hud';
import { enableOffline } from './ui/offline';
import { TICK_MS } from './sim/protocol';
import type { FromWorker, ToWorker } from './sim/protocol';

const DEFAULT_UNITS = 300;
const SEED = 20261221;

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const hudEl = document.querySelector<HTMLElement>('#hud')!;
const toastEl = document.querySelector<HTMLElement>('#toast')!;

const scene = new BattleScene(canvas);
const hud = new Hud(hudEl);

function fit(): void {
  // Size the drawing to the canvas as laid out, which includes the Home indicator area.
  const rect = canvas.getBoundingClientRect();
  scene.resize(Math.round(rect.width), Math.round(rect.height));
}
window.addEventListener('resize', fit);
fit();

// The units shown can be set in the address bar, e.g. ?units=500, for the stress test.
const params = new URLSearchParams(location.search);
const unitCount = Math.max(0, Math.min(2000, Number(params.get('units') ?? DEFAULT_UNITS) || 0));

let prev: Float32Array = new Float32Array(0);
let next: Float32Array = new Float32Array(0);
let headings: Float32Array = new Float32Array(0);
let lastSnapshotAt = performance.now();

const worker = new Worker(new URL('./sim/sim.worker.ts', import.meta.url), { type: 'module' });
worker.onmessage = (event: MessageEvent<FromWorker>) => {
  const msg = event.data;
  prev = next;
  next = msg.positions;
  headings = msg.headings;
  lastSnapshotAt = performance.now();
  hud.stepMs = msg.stepMs;
  hud.units = msg.headings.length;
  hud.tick = msg.tick;
  document.body.dataset.tick = String(msg.tick);
};
const start: ToWorker = { type: 'start', seed: SEED, unitCount };
worker.postMessage(start);

function loop(now: number): void {
  const t = Math.min((now - lastSnapshotAt) / TICK_MS, 1);
  scene.updateUnits(prev, next, headings, t);
  scene.render();
  hud.frame(now);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Stop iPadOS from treating game gestures as page zoom or scroll.
for (const type of ['gesturestart', 'gesturechange', 'dblclick'] as const) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

enableOffline((message) => {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 3000);
  document.body.dataset.offlineReady = 'true';
});
