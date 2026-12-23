import { describe, expect, it } from 'vitest';
import { StepHistogram } from '../../src/ui/perf';
import { FightSpeed, type Sample } from '../../src/ui/perf';
import { StressRun, formatReport, judge } from '../../src/ui/stress-run';
import type { RunRecord, RunSettings } from '../../src/ui/stress-run';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  key(i: number): string | null {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

const SETTINGS: RunSettings = { units: 300, scale: 2, shadows: true, screen: '1180x820 at 2x', userAgent: 'test', version: '0.0.0' };

function sample(at: number, fps: number, step = 2, heapMB: number | null = null): Sample {
  return { at, fps, frames: fps, ms: 1000, steps: new Array(15).fill(step), calls: 9, triangles: 12000, heapMB, gpuEstimateMB: 40 };
}

/** Plays a full run where fps falls linearly from `startFps` to `endFps`. */
function play(startFps: number, endFps: number, minutes = 15, step = 2, heapMB: number | null = null): RunRecord {
  const run = new StressRun(new MemoryStorage());
  const total = minutes * 60;
  run.start(SETTINGS, total * 1000, 0);
  for (let s = 1; s <= total; s++) {
    run.addSample(sample(s * 1000, startFps + ((endFps - startFps) * s) / total, step, heapMB));
  }
  run.setRepeat([42, 42], 900);
  return run.record!;
}

describe('stress test run', () => {
  it('records fifteen one-minute windows', () => {
    const rec = play(60, 60);
    expect(rec.status).toBe('finished');
    expect(rec.segments).toHaveLength(15);
    expect(rec.segments[0]!.avgFps).toBeCloseTo(60);
  });

  it('passes a steady 50 fps run', () => {
    const checks = judge(play(52, 50));
    expect(checks.every((c) => c.pass)).toBe(true);
  });

  it('fails when the last minute is under 37.5 fps', () => {
    const checks = judge(play(40, 36));
    expect(checks.find((c) => c.name === 'Last minute fps')!.pass).toBe(false);
  });

  it('fails when the iPad slows by 20% or more from heat', () => {
    const checks = judge(play(60, 45));
    expect(checks.find((c) => c.name.startsWith('Slowdown'))!.pass).toBe(false);
    expect(checks.find((c) => c.name === 'Last minute fps')!.pass).toBe(true);
  });

  it('fails slow rules updates', () => {
    expect(judge(play(55, 55, 15, 30)).find((c) => c.name === 'Rules update time')!.pass).toBe(false);
  });

  it('judges memory where the browser reports it', () => {
    expect(judge(play(55, 55, 15, 2, 380)).find((c) => c.name === 'Memory')!.pass).toBe(false);
    expect(judge(play(55, 55, 15, 2, 100)).find((c) => c.name === 'Memory')!.pass).toBe(true);
  });

  it('marks a run that was still going when the app reopened as interrupted', () => {
    const storage = new MemoryStorage();
    const run = new StressRun(storage);
    run.start(SETTINGS, 900_000, 0);
    for (let s = 1; s <= 200; s++) run.addSample(sample(s * 1000, 55));
    const reopened = new StressRun(storage).recoverUnseen();
    expect(reopened!.status).toBe('interrupted');
    expect(reopened!.segments).toHaveLength(3);
    const text = formatReport(reopened!);
    expect(text).toContain('Result: FAIL');
    expect(text).toContain('closed or reloaded at 3:20');
  });

  it('writes a report with every window', () => {
    const text = formatReport(play(55, 54));
    expect(text).toContain('Result: PASS');
    expect(text).toContain('Minute by minute');
    expect(text.split('\n').filter((l) => /^\s+\d+\s+\d/.test(l))).toHaveLength(15);
  });
});

describe('rules time histogram', () => {
  it('finds percentiles to a quarter millisecond', () => {
    const h = new StepHistogram();
    for (let i = 0; i < 99; i++) h.add(1.1);
    h.add(30);
    expect(h.percentile(0.99)).toBe(1.25);
    expect(h.percentile(1)).toBe(30); // never above the slowest update
    expect(h.max).toBe(30);
  });
});

describe('the speed of a fight in the Battle lab', () => {
  it('leaves out the first two seconds, and gives the average and the slowest second', () => {
    const fight = new FightSpeed();
    fight.add(sample(1000, 5));
    fight.add(sample(2000, 10));
    expect(fight.measured).toBe(false);
    fight.add(sample(3000, 60, 4));
    fight.add(sample(4000, 40, 4));
    expect(fight.measured).toBe(true);
    expect(fight.report()).toBe('50 frames a second on average, 40 in the slowest second; rules 4.0 ms on average, 4.0 ms or less in 99 of 100.');
    fight.reset();
    expect(fight.measured).toBe(false);
  });
});
