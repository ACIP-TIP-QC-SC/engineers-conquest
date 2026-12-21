import { StepHistogram } from './perf';
import type { Sample } from './perf';

/**
 * The 15-minute stress test. It splits the run into one-minute windows,
 * saves after each one (so a crash still leaves a record), and judges the
 * result against the derated limits in the development plan.
 */

export const PASS_FPS = 37.5;
export const PASS_RULES_MS = 24;
export const PASS_MEMORY_MB = 400;
export const PASS_SLOWDOWN_PCT = 20;
const STORAGE_KEY = 'ec-stress-run';

export interface RunSettings {
  units: number;
  scale: number;
  shadows: boolean;
  screen: string;
  userAgent: string;
  version: string;
}

export interface Segment {
  index: number;
  frames: number;
  ms: number;
  avgFps: number;
  minFps: number;
  stepAvg: number;
  stepP99: number;
  stepMax: number;
  heapMaxMB: number | null;
  gpuMaxMB: number;
  calls: number;
  triangles: number;
}

export type RunStatus = 'running' | 'finished' | 'interrupted' | 'left' | 'stopped';

export interface RunRecord {
  status: RunStatus;
  startedAt: string;
  settings: RunSettings;
  durationMs: number;
  windowMs: number;
  elapsedMs: number;
  segments: Segment[];
  stepCounts: number[];
  stepMax: number;
  stepSum: number;
  repeat: { checksums: [number, number]; ticks: number } | null;
  /** Whether the results have been shown on screen. */
  seen?: boolean;
}

export interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

/** Length of each recorded window: a minute, or a third of a short test run. */
export function windowLength(durationMs: number): number {
  return Math.min(60_000, durationMs / 3);
}

export class StressRun {
  record: RunRecord | null = null;
  private startAt = 0;
  private seg: { frames: number; ms: number; minFps: number; hist: StepHistogram; heap: number | null; gpu: number; calls: number; triangles: number } | null = null;
  private runHist = new StepHistogram();
  private sinceSave = 0;
  private readonly storage: Storage | null;
  onFinish: (record: RunRecord) => void = () => {};
  onProgress: (elapsedMs: number, durationMs: number) => void = () => {};

  constructor(storage: Storage | null) {
    this.storage = storage;
  }

  get running(): boolean {
    return this.record?.status === 'running';
  }

  /**
   * The last run, if its results were never shown. A run still marked as
   * running when the app opens crashed or was closed, so it is marked interrupted.
   */
  recoverUnseen(): RunRecord | null {
    const saved = this.load();
    if (!saved) return null;
    if (saved.status === 'running') {
      saved.status = 'interrupted';
      this.save(saved);
    }
    return saved.seen ? null : saved;
  }

  markSeen(rec: RunRecord): void {
    rec.seen = true;
    if (rec.status !== 'running') this.save(rec);
  }

  lastRecord(): RunRecord | null {
    return this.load();
  }

  start(settings: RunSettings, durationMs: number, now: number): void {
    this.startAt = now;
    this.runHist = new StepHistogram();
    this.seg = null;
    this.record = {
      status: 'running',
      startedAt: new Date().toISOString(),
      settings,
      durationMs,
      windowMs: windowLength(durationMs),
      elapsedMs: 0,
      segments: [],
      stepCounts: this.runHist.counts,
      stepMax: 0,
      stepSum: 0,
      repeat: null,
    };
    this.save(this.record);
  }

  addSample(s: Sample): void {
    const rec = this.record;
    if (!rec || rec.status !== 'running') return;
    const elapsed = s.at - this.startAt;
    // The last window also takes the sample that crosses the finish line.
    const windows = Math.max(1, Math.round(rec.durationMs / rec.windowMs));
    const index = Math.min(windows - 1, Math.floor(Math.max(0, elapsed - 1) / rec.windowMs));
    if (this.seg && index > rec.segments.length) this.closeSegment();
    if (!this.seg) {
      this.seg = { frames: 0, ms: 0, minFps: Infinity, hist: new StepHistogram(), heap: null, gpu: 0, calls: 0, triangles: 0 };
    }
    const seg = this.seg;
    seg.frames += s.frames;
    seg.ms += s.ms;
    seg.minFps = Math.min(seg.minFps, s.fps);
    for (const ms of s.steps) {
      seg.hist.add(ms);
      this.runHist.add(ms);
    }
    if (s.heapMB !== null) seg.heap = Math.max(seg.heap ?? 0, s.heapMB);
    seg.gpu = Math.max(seg.gpu, s.gpuEstimateMB);
    seg.calls = Math.max(seg.calls, s.calls);
    seg.triangles = Math.max(seg.triangles, s.triangles);
    rec.elapsedMs = elapsed;
    this.onProgress(elapsed, rec.durationMs);
    // Save often enough that a crash report says roughly when it happened.
    if (++this.sinceSave >= 10) {
      this.sinceSave = 0;
      this.save(rec);
    }
    if (elapsed >= rec.durationMs) {
      this.closeSegment();
      this.end('finished');
    }
  }

  /** Ends the run early: 'left' when the app was hidden, 'stopped' by the button. */
  end(status: RunStatus): void {
    const rec = this.record;
    if (!rec || rec.status !== 'running') return;
    if (status !== 'finished') this.seg = null; // a partial window is not counted
    rec.status = status;
    this.save(rec);
    this.onFinish(rec);
  }

  setRepeat(checksums: [number, number], ticks: number): void {
    if (!this.record) return;
    this.record.repeat = { checksums, ticks };
    this.save(this.record);
  }

  private closeSegment(): void {
    const rec = this.record;
    const seg = this.seg;
    if (!rec || !seg || seg.ms === 0) return;
    rec.segments.push({
      index: rec.segments.length,
      frames: seg.frames,
      ms: seg.ms,
      avgFps: (seg.frames * 1000) / seg.ms,
      minFps: seg.minFps,
      stepAvg: seg.hist.total ? seg.hist.sum / seg.hist.total : 0,
      stepP99: seg.hist.percentile(0.99),
      stepMax: seg.hist.max,
      heapMaxMB: seg.heap,
      gpuMaxMB: seg.gpu,
      calls: seg.calls,
      triangles: seg.triangles,
    });
    rec.stepCounts = this.runHist.counts;
    rec.stepMax = this.runHist.max;
    rec.stepSum = this.runHist.sum;
    this.seg = null;
    this.save(rec);
  }

  private save(rec: RunRecord): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(rec));
    } catch {
      // Storage full or blocked: the run still works, it just can't survive a crash.
    }
  }

  private load(): RunRecord | null {
    try {
      const text = this.storage?.getItem(STORAGE_KEY);
      return text ? (JSON.parse(text) as RunRecord) : null;
    } catch {
      return null;
    }
  }
}

/** Judges a run against the derated pass limits. */
export function judge(rec: RunRecord): Check[] {
  const checks: Check[] = [];
  const first = rec.segments[0];
  const last = rec.segments[rec.segments.length - 1];
  const finished = rec.status === 'finished';
  const windowName = rec.windowMs >= 60_000 ? 'minute' : 'window';

  checks.push({
    name: `Last ${windowName} fps`,
    pass: finished && !!last && last.avgFps >= PASS_FPS,
    detail: last ? `${last.avgFps.toFixed(1)} average, lowest second ${last.minFps.toFixed(0)} (needs ${PASS_FPS} or better)` : 'not recorded',
  });

  const hist = new StepHistogram(rec.stepCounts);
  const p99 = hist.percentile(0.99);
  checks.push({
    name: 'Rules update time',
    pass: hist.total > 0 && p99 < PASS_RULES_MS,
    detail: `99% of updates within ${p99.toFixed(2)} ms, slowest ${rec.stepMax.toFixed(1)} ms (needs under ${PASS_RULES_MS} ms)`,
  });

  const heaps = rec.segments.map((s) => s.heapMaxMB).filter((v): v is number => v !== null);
  const gpu = Math.max(0, ...rec.segments.map((s) => s.gpuMaxMB));
  if (heaps.length) {
    const heap = Math.max(...heaps);
    checks.push({
      name: 'Memory',
      pass: heap + gpu < PASS_MEMORY_MB,
      detail: `${heap.toFixed(0)} MB JavaScript + about ${gpu.toFixed(0)} MB graphics (needs under ${PASS_MEMORY_MB} MB)`,
    });
  } else {
    checks.push({
      name: 'Memory',
      pass: finished,
      detail: `Safari does not report it; judged by no crash or reload (graphics about ${gpu.toFixed(0)} MB)`,
    });
  }

  if (first && last && rec.segments.length > 1) {
    const slow = ((first.avgFps - last.avgFps) / first.avgFps) * 100;
    checks.push({
      name: `Slowdown, first to last ${windowName}`,
      pass: finished && slow < PASS_SLOWDOWN_PCT,
      detail: `${first.avgFps.toFixed(1)} to ${last.avgFps.toFixed(1)} fps, ${slow <= 0 ? 'no slowdown' : `${slow.toFixed(1)}% slower`} (needs under ${PASS_SLOWDOWN_PCT}%)`,
    });
  } else {
    checks.push({ name: 'Slowdown', pass: false, detail: 'needs at least two recorded windows' });
  }

  const statusText: Record<RunStatus, string> = {
    finished: 'run finished',
    running: 'run still going',
    interrupted: `the app closed or reloaded at ${clock(rec.elapsedMs)}`,
    left: `the app was left at ${clock(rec.elapsedMs)}; keep it open for the whole run`,
    stopped: `stopped by hand at ${clock(rec.elapsedMs)}`,
  };
  checks.push({ name: 'No crash', pass: finished, detail: statusText[rec.status] });

  if (rec.repeat) {
    const [a, b] = rec.repeat.checksums;
    checks.push({
      name: 'Repeat check',
      pass: a === b,
      detail: a === b ? `same seed gave the same checksum twice (${a})` : `checksums differ: ${a} and ${b}`,
    });
  } else {
    checks.push({ name: 'Repeat check', pass: false, detail: finished ? 'still running' : 'not run' });
  }
  return checks;
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Plain-text results to paste into a message. */
export function formatReport(rec: RunRecord): string {
  const checks = judge(rec);
  const pass = checks.every((c) => c.pass);
  const s = rec.settings;
  const lines = [
    `Engineer's Conquest stress test, v${s.version}`,
    `Result: ${pass ? 'PASS' : 'FAIL'}`,
    `Started: ${new Date(rec.startedAt).toLocaleString()}`,
    `Settings: ${s.units} tanks, resolution ${s.scale}, shadows ${s.shadows ? 'on' : 'off'}, screen ${s.screen}`,
    `Length: ${clock(rec.elapsedMs)} of ${clock(rec.durationMs)}`,
    '',
    'Checks (limits include the 20% reserve)',
    ...checks.map((c) => `[${c.pass ? 'PASS' : 'FAIL'}] ${c.name}: ${c.detail}`),
    '',
    rec.windowMs >= 60_000 ? 'Minute by minute' : `Window by window (${(rec.windowMs / 1000).toFixed(0)} s each)`,
    '  #   avg fps  low fps  rules avg / 99% / max ms  draws  triangles',
    ...rec.segments.map(
      (g) =>
        `${String(g.index + 1).padStart(3)}  ${g.avgFps.toFixed(1).padStart(7)}  ${g.minFps.toFixed(0).padStart(7)}  ` +
        `${`${g.stepAvg.toFixed(2)} / ${g.stepP99.toFixed(2)} / ${g.stepMax.toFixed(1)}`.padStart(24)}  ` +
        `${String(g.calls).padStart(5)}  ${String(g.triangles).padStart(9)}`,
    ),
    '',
    `Device: ${s.userAgent}`,
  ];
  return lines.join('\n');
}
