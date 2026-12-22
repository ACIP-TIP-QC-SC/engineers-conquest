/**
 * Fog of war helpers. Sight is worked out on whole tiles: each side has one bit
 * in a map of tiles it sees now. Plain whole-number circles; nothing blocks sight.
 */

/** For each sight radius (tiles): half the width of the circle at each row from the middle out. */
const SPANS: number[][] = [];

function spans(r: number): number[] {
  let s = SPANS[r];
  if (!s) {
    s = [];
    for (let dy = 0; dy <= r; dy++) {
      let dx = r;
      // A little rounder than dx*dx + dy*dy <= r*r, which leaves single-tile spikes.
      while (dx * dx + dy * dy > r * r + r) dx--;
      s.push(dx);
    }
    SPANS[r] = s;
  }
  return s;
}

/** Sets `bit` on every tile of `map` (width x height) within `r` tiles of tile (tx, ty). */
export function reveal(map: Uint8Array, width: number, height: number, tx: number, ty: number, r: number, bit: number): void {
  const s = spans(r);
  for (let dy = -r; dy <= r; dy++) {
    const y = ty + dy;
    if (y < 0 || y >= height) continue;
    const w = s[dy < 0 ? -dy : dy]!;
    const from = y * width + Math.max(0, tx - w);
    const to = y * width + Math.min(width - 1, tx + w);
    for (let c = from; c <= to; c++) map[c]! |= bit;
  }
}

/** What the player's screen gets for each tile: never seen, seen before, in sight now. */
export const FOG_UNSEEN = 0;
export const FOG_SEEN = 1;
export const FOG_CLEAR = 2;
