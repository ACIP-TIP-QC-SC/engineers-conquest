/**
 * Measures the things the stress test is judged on. Every second of drawn
 * frames becomes one Sample; the on-screen panel and the 15-minute run both
 * read those samples.
 */

export interface Sample {
  /** Milliseconds since the page opened, at the end of this second. */
  at: number;
  fps: number;
  frames: number;
  /** Real length of this sample, in milliseconds (about 1,000). */
  ms: number;
  /** Rules update times that arrived during this second. */
  steps: number[];
  calls: number;
  triangles: number;
  /** JavaScript memory in MB where the browser reports it (not Safari), else null. */
  heapMB: number | null;
  gpuEstimateMB: number;
}

interface MemoryInfo {
  usedJSHeapSize: number;
}

export function jsHeapMB(): number | null {
  const mem = (performance as Performance & { memory?: MemoryInfo }).memory;
  return mem ? mem.usedJSHeapSize / (1024 * 1024) : null;
}

/** Histogram of rules times in quarter-millisecond bins, for percentiles. */
export class StepHistogram {
  static readonly BINS = 400; // up to 100 ms; the last bin holds anything slower
  readonly counts: number[];
  total = 0;
  max = 0;
  sum = 0;

  constructor(counts?: number[]) {
    this.counts = counts ?? new Array<number>(StepHistogram.BINS).fill(0);
    for (const c of this.counts) this.total += c;
  }

  add(ms: number): void {
    const bin = Math.min(StepHistogram.BINS - 1, Math.floor(ms * 4));
    this.counts[bin]!++;
    this.total++;
    this.sum += ms;
    if (ms > this.max) this.max = ms;
  }

  /** Upper edge of the bin holding the given fraction (0..1) of updates. */
  percentile(p: number): number {
    if (this.total === 0) return 0;
    const want = Math.ceil(this.total * p);
    let seen = 0;
    for (let b = 0; b < this.counts.length; b++) {
      seen += this.counts[b]!;
      if (seen >= want) return this.max > 0 ? Math.min((b + 1) / 4, this.max) : (b + 1) / 4;
    }
    return StepHistogram.BINS / 4;
  }

  merge(other: StepHistogram): void {
    other.counts.forEach((c, b) => (this.counts[b]! += c));
    this.total += other.total;
    this.sum += other.sum;
    this.max = Math.max(this.max, other.max);
  }
}

export class PerfMonitor {
  private frames = 0;
  private windowStart = -1;
  private steps: number[] = [];
  private listeners: ((s: Sample) => void)[] = [];
  readonly recent: Sample[] = [];

  onSample(fn: (s: Sample) => void): void {
    this.listeners.push(fn);
  }

  step(ms: number): void {
    this.steps.push(ms);
  }

  /** Call once per drawn frame. `stats` is read only when a second completes. */
  frame(now: number, stats: () => { calls: number; triangles: number; gpuEstimateMB: number }): void {
    if (this.windowStart < 0) {
      this.windowStart = now;
      return;
    }
    this.frames++;
    const elapsed = now - this.windowStart;
    if (elapsed < 1000) return;
    const s = stats();
    const sample: Sample = {
      at: now,
      fps: (this.frames * 1000) / elapsed,
      frames: this.frames,
      ms: elapsed,
      steps: this.steps,
      calls: s.calls,
      triangles: s.triangles,
      heapMB: jsHeapMB(),
      gpuEstimateMB: s.gpuEstimateMB,
    };
    this.frames = 0;
    this.windowStart = now;
    this.steps = [];
    this.recent.push(sample);
    if (this.recent.length > 10) this.recent.shift();
    for (const fn of this.listeners) fn(sample);
  }

  /** Forget partial data, e.g. after the app was hidden. */
  restartWindow(): void {
    this.windowStart = -1;
    this.frames = 0;
    this.steps = [];
  }
}

/** The first seconds after a start are for loading, not fighting. */
const SETTLE_SAMPLES = 2;

/** How smoothly one fight ran, from its samples. */
export class FightSpeed {
  private seen = 0;
  private frames = 0;
  private ms = 0;
  private low = Infinity;
  private steps = new StepHistogram();

  reset(): void {
    this.seen = 0;
    this.frames = 0;
    this.ms = 0;
    this.low = Infinity;
    this.steps = new StepHistogram();
  }

  add(s: Sample): void {
    if (this.seen++ < SETTLE_SAMPLES) return;
    this.frames += s.frames;
    this.ms += s.ms;
    this.low = Math.min(this.low, s.fps);
    for (const step of s.steps) this.steps.add(step);
  }

  get measured(): boolean {
    return this.ms > 0;
  }

  /** One line for the end of the fight. */
  report(): string {
    const average = (this.frames * 1000) / this.ms;
    const rules = this.steps.total ? `; rules ${(this.steps.sum / this.steps.total).toFixed(1)} ms on average, ${this.steps.percentile(0.99).toFixed(1)} ms or less in 99 of 100` : '';
    return `${average.toFixed(0)} frames a second on average, ${this.low.toFixed(0)} in the slowest second${rules}.`;
  }
}
