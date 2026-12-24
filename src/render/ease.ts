/**
 * Keeps the game smooth: when it falls short of 60 pictures a second for a while, the picture is drawn with
 * fewer dots, in two small steps that are hard to see in the middle of a battle. If that isn't enough, models are
 * drawn one level simpler, and then once more. Simpler models stay until the next match, so that nothing
 * flickers between two looks; the full number of dots comes back once the crowd is gone.
 */

/** Below this many pictures a second it is not smooth: for fewer dots, and for simpler models. */
const SHORT = 56;
const VERY_SHORT = 50;
/** For so many seconds in a row. A shorter dip (a match starting, a Capstone) doesn't count. */
const FOR = 3;
const FOR_MODELS = 4;
/** The share of the dots across and down that is drawn, step by step. */
const DOTS = [1, 0.86, 0.75] as const;
/** The simplest level of models there is. */
const MOST = 2;
/** The dots come back when it was smooth for so many seconds and no more than this share of the crowd is in view. */
const CALM_FOR = 8;
const CALM = 0.5;

export class Ease {
  /** How many levels simpler models are: 0, 1 or 2. */
  steps = 0;
  private dots = 0;
  private slow = 0;
  private smooth = 0;
  /** How many units were in view when the dots were last made fewer. */
  private crowd = 0;

  /** The share of the dots to draw, across and down. */
  get sharp(): number {
    return DOTS[this.dots]!;
  }

  /** Takes one second's pictures, with `units` in view. `models`: they may become simpler. Gives back whether anything changed. */
  add(fps: number, units = 0, models = true): boolean {
    const more = this.dots + 1 < DOTS.length;
    this.slow = fps < (more ? SHORT : VERY_SHORT) ? this.slow + 1 : 0;
    this.smooth = fps >= SHORT ? this.smooth + 1 : 0;
    if (more && this.slow >= FOR) {
      this.dots++;
      this.crowd = units;
    } else if (!more && models && this.steps < MOST && this.slow >= FOR_MODELS) {
      this.steps++;
    } else if (this.dots > 0 && this.smooth >= CALM_FOR && units <= this.crowd * CALM) {
      this.dots = 0;
      this.smooth = 0;
      return true;
    } else return false;
    this.slow = 0;
    return true;
  }

  /** A new match, or one that comes back from the background. */
  reset(all: boolean): void {
    this.slow = 0;
    this.smooth = 0;
    if (!all) return;
    this.steps = 0;
    this.dots = 0;
  }
}
