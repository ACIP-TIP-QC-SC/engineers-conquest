import type { Sample } from './perf';

/** The on-screen measurement panel, updated once a second. */
export class Hud {
  private readonly el: HTMLElement;
  units = 0;
  tick = 0;
  checksum = 0;
  shells = 0;
  testLine = '';

  constructor(el: HTMLElement) {
    this.el = el;
  }

  update(sample: Sample, recent: readonly Sample[]): void {
    const low = Math.min(...recent.map((s) => s.fps));
    const steps = recent.flatMap((s) => s.steps);
    const stepAvg = steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : 0;
    const stepMax = steps.length ? Math.max(...steps) : 0;
    const heap = sample.heapMB === null ? 'n/a in Safari' : `${sample.heapMB.toFixed(0)} MB`;
    const online = navigator.onLine ? 'online' : 'offline';
    const lines = [
      `<span class="big">${sample.fps.toFixed(0)} fps</span>  lowest ${low.toFixed(0)} (10 s)`,
      `rules ${stepAvg.toFixed(2)} ms avg · ${stepMax.toFixed(1)} ms max`,
      `draws ${sample.calls} · triangles ${(sample.triangles / 1000).toFixed(1)}k`,
      `memory: JS ${heap} · graphics ~${sample.gpuEstimateMB.toFixed(0)} MB`,
      `${this.units} tanks · ${this.shells} shells · tick ${this.tick}`,
      `checksum ${this.checksum.toString(16).padStart(8, '0')} · ${online} · v${__APP_VERSION__}`,
      `view ${window.innerWidth}x${window.innerHeight} of screen ${screen.width}x${screen.height}`,
    ];
    if (this.testLine) lines.push(this.testLine);
    this.el.innerHTML = lines.join('\n');
  }
}
