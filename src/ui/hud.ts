/** Small on-screen readout: fps, rules time, unit count, offline status, version. */
export class Hud {
  private readonly el: HTMLElement;
  private frames = 0;
  private windowStart = performance.now();
  private fps = 0;
  stepMs = 0;
  units = 0;
  tick = 0;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  frame(now: number): void {
    this.frames++;
    const elapsed = now - this.windowStart;
    if (elapsed >= 500) {
      this.fps = Math.round((this.frames * 1000) / elapsed);
      this.frames = 0;
      this.windowStart = now;
      this.render();
    }
  }

  private render(): void {
    const online = navigator.onLine ? 'online' : 'offline';
    this.el.textContent =
      `${this.fps} fps · rules ${this.stepMs.toFixed(1)} ms · ${this.units} units · tick ${this.tick} · ${online} · v${__APP_VERSION__}`;
  }
}
