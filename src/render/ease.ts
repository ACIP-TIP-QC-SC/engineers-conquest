/**
 * Keeps the game smooth: when it falls short of 60 pictures a second for a while, models are drawn one
 * level simpler, and if that isn't enough, once more. It stays so until the next match, so that nothing
 * flickers between two looks.
 */

/** Below this many pictures a second it is not smooth. */
const SHORT = 50;
/** For so many seconds in a row. A shorter dip (a match starting, a Capstone) doesn't count. */
const FOR = 4;
/** The simplest level there is. */
const MOST = 2;

export class Ease {
  /** How many levels simpler: 0, 1 or 2. */
  steps = 0;
  private slow = 0;

  /** Takes one second's pictures. Gives back whether the level changed. */
  add(fps: number): boolean {
    this.slow = fps < SHORT ? this.slow + 1 : 0;
    if (this.slow < FOR || this.steps >= MOST) return false;
    this.slow = 0;
    this.steps++;
    return true;
  }

  /** A new match, or one that comes back from the background. */
  reset(all: boolean): void {
    this.slow = 0;
    if (all) this.steps = 0;
  }
}
