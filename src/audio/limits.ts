/** Keeps a big battle from turning into noise: at most so many sounds at once, and never the same one twice in a blink. */

/** Sounds at once, over everything. */
export const MOST = 26;
/** Of the same name. */
const SAME = 4;
/** Seconds between two of the same name. */
const APART = 0.045;

export class Limits {
  private readonly playing: { name: string; loud: number; end: number }[] = [];
  private readonly last = new Map<string, number>();

  /** Whether `name` may start at `at` (seconds) for `long` seconds. A loud one may go over the top; a faint one may not. */
  admit(name: string, loud: number, at: number, long: number, now: number): boolean {
    for (let k = this.playing.length - 1; k >= 0; k--) if (this.playing[k]!.end <= now) this.playing.splice(k, 1);
    if (Math.abs(at - (this.last.get(name) ?? -1)) < APART) return false;
    let same = 0;
    let louder = 0;
    for (const p of this.playing) {
      if (p.name === name) same++;
      if (p.loud >= loud) louder++;
    }
    if (same >= SAME || louder >= MOST - 6 || this.playing.length >= MOST) return false;
    this.last.set(name, at);
    this.playing.push({ name, loud, end: at + long });
    return true;
  }

  clear(): void {
    this.playing.length = 0;
  }
}
