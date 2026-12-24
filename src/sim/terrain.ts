import type { Rect } from './config';

/**
 * The ground of a map, one value per tile, worked out from the shapes in
 * `data/maps/` with whole numbers only. Two levels: low ground and plateaus.
 * A cliff is the rim of a plateau: one blocked tile wide, sloping down to the
 * low ground, so whatever keeps units off rock keeps them off cliffs too. The
 * outer lane of a ramp is a cliff as well: a ramp is entered from its ends only.
 */

export const GROUND = 0;
/** Harvesters can't cross it (except those that can). */
export const ROUGH = 1;
export const MOUNTAIN = 2;
export const WATER = 3;
/** A block of city buildings. */
export const CITY = 4;
export const FOREST = 5;
export const CLIFF = 6;
export const RAMP = 7;
/** The deck of a bridge: open ground over water that takes no building. */
export const BRIDGE = 8;

/** What a building can't stand on, in Ground.noBuild. */
export const NO_BUILD_ROCK = 1;
export const NO_BUILD_SLOPE = 2;
export const NO_BUILD_BRIDGE = 3;

/** The side of a ramp that is high. */
export type Side = 'N' | 'S' | 'E' | 'W';
export type RampDef = readonly [x: number, y: number, w: number, h: number, high: Side];
export type Shape = readonly (readonly [number, number])[];

/**
 * The shapes of a map as its data file gives them. With `turned`, each one is there again, turned half a
 * turn. With `mirrored` (maps for four), the file has one quarter of the map, and each shape is there four
 * times: as it is, turned half a turn, mirrored left to right and mirrored top to bottom. With `across`
 * (a map for five), the file has the left half, and each shape is there again mirrored left to right.
 */
export interface TerrainDef {
  width: number;
  height: number;
  turned?: number;
  mirrored?: number;
  across?: number;
  plateaus?: readonly Shape[];
  ramps?: readonly RampDef[];
  mountains?: readonly Shape[];
  water?: readonly Shape[];
  /** With islands, everything outside them is water. */
  islands?: readonly Shape[];
  /** Rectangles over the water, crossed along their longer side. Their ends lie on land. */
  bridges?: readonly Rect[];
  rough?: readonly Shape[];
  blocks?: readonly Rect[];
  forests?: readonly Rect[];
  /** One tall city block. */
  landmark?: Rect;
}

export interface Ground {
  width: number;
  height: number;
  /** One of the kinds above for each tile. */
  kind: Uint8Array;
  /** 1 on plateaus (their cliffs included), 0 on low ground and ramps. */
  level: Uint8Array;
  /** On a ramp: how far up it goes at its two ends, for drawing (see heightsOf). */
  ramps: readonly RampDef[];
  /** Number of the ramp a tile is on plus 1, or 0. */
  rampOf: Uint8Array;
  /** 1 where ground units can't go. */
  rock: Uint8Array;
  /** 0 where a building may stand, else why not. */
  noBuild: Uint8Array;
  /** 1 where shots are stopped: mountains and city blocks. */
  stops: Uint8Array;
  /** 1 where something that stops shots is within COVER_TILES; elsewhere every shot is clear. */
  cover: Uint8Array;
  /** Whether there is any rough ground. */
  hasRough: boolean;
}

/** Longer than any weapon reaches (tiles). */
export const COVER_TILES = 12;

const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
] as const;

/** Whether the middle of tile (x, y) is inside a shape. Whole numbers: everything is doubled. */
export function inShape(shape: Shape, x: number, y: number): boolean {
  const px = 2 * x + 1;
  const py = 2 * y + 1;
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const ax = 2 * shape[i]![0];
    const ay = 2 * shape[i]![1];
    const bx = 2 * shape[j]![0];
    const by = 2 * shape[j]![1];
    if (ay > py === by > py) continue;
    // Which side of the edge the point is on.
    const cross = (px - ax) * (by - ay) - (py - ay) * (bx - ax);
    if (by > ay ? cross < 0 : cross > 0) inside = !inside;
  }
  return inside;
}

/** Whether a copy of a shape is mirrored left to right, and top to bottom. Both together are half a turn. */
export type Flip = readonly [across: boolean, down: boolean];
const ONCE: readonly Flip[] = [[false, false]];
const TWICE: readonly Flip[] = [...ONCE, [true, true]];
const FOUR_TIMES: readonly Flip[] = [...TWICE, [true, false], [false, true]];
const ACROSS: readonly Flip[] = [...ONCE, [true, false]];

/** The copies of each shape on a map, the shape itself first. */
export function flipsOf(d: { turned?: number; mirrored?: number; across?: number }): readonly Flip[] {
  return d.mirrored ? FOUR_TIMES : d.across ? ACROSS : d.turned ? TWICE : ONCE;
}

export function flipRect(d: { width: number; height: number }, [x, y, w, h]: Rect, [across, down]: Flip): Rect {
  return [across ? d.width - x - w : x, down ? d.height - y - h : y, w, h];
}

function flipSide(side: Side, [across, down]: Flip): Side {
  if (side === 'N' || side === 'S') return down ? (side === 'N' ? 'S' : 'N') : side;
  return across ? (side === 'E' ? 'W' : 'E') : side;
}

/** All rectangles of a list, their copies included (a rectangle that is its own copy is there once). */
export function allRects(d: TerrainDef, list: readonly Rect[] = []): Rect[] {
  const out = [...list];
  for (const flip of flipsOf(d).slice(1)) {
    for (const r of list) {
      const t = flipRect(d, r, flip);
      if (!out.some((o) => o.every((v, k) => v === t[k]))) out.push(t);
    }
  }
  return out;
}

export function buildGround(d: TerrainDef): Ground {
  const { width, height } = d;
  const cells = width * height;
  const kind = new Uint8Array(cells);
  const level = new Uint8Array(cells);
  const rampOf = new Uint8Array(cells);
  const flips = flipsOf(d);

  const paint = (shapes: readonly Shape[] | undefined, set: (c: number) => void): void => {
    for (const s of shapes ?? []) {
      const xs = s.map((p) => p[0]);
      const ys = s.map((p) => p[1]);
      const x1 = Math.min(width, Math.max(...xs) + 1);
      const y1 = Math.min(height, Math.max(...ys) + 1);
      for (let y = Math.max(0, Math.min(...ys)); y < y1; y++) {
        for (let x = Math.max(0, Math.min(...xs)); x < x1; x++) {
          if (!inShape(s, x, y)) continue;
          for (const [across, down] of flips) set((down ? height - 1 - y : y) * width + (across ? width - 1 - x : x));
        }
      }
    }
  };
  const fill = (x: number, y: number, w: number, h: number, set: (c: number) => void): void => {
    for (let ty = Math.max(0, y); ty < Math.min(height, y + h); ty++) {
      for (let tx = Math.max(0, x); tx < Math.min(width, x + w); tx++) set(ty * width + tx);
    }
  };

  paint(d.plateaus, (c) => (level[c] = 1));
  if (d.islands) {
    const land = new Uint8Array(cells);
    paint(d.islands, (c) => (land[c] = 1));
    for (let c = 0; c < cells; c++) {
      if (land[c]) continue;
      kind[c] = WATER;
      level[c] = 0;
    }
  }
  paint(d.water, (c) => {
    kind[c] = WATER;
    level[c] = 0;
  });
  paint(d.rough, (c) => {
    if (kind[c] === GROUND) kind[c] = ROUGH;
  });
  paint(d.mountains, (c) => (kind[c] = MOUNTAIN));

  const ramps: RampDef[] = [];
  for (const [x, y, w, h, side] of d.ramps ?? []) {
    for (const flip of flips) ramps.push([...flipRect(d, [x, y, w, h], flip), flipSide(side, flip)] as unknown as RampDef);
  }
  // The ground behind the high side is always plateau, so a ramp's whole top edge joins it.
  for (const [x, y, w, h, side] of ramps) {
    const pad: Rect = side === 'N' ? [x, y - 9, w, 9] : side === 'S' ? [x, y + h, w, 9] : side === 'W' ? [x - 9, y, 9, h] : [x + w, y, 9, h];
    fill(...pad, (c) => {
      kind[c] = GROUND;
      level[c] = 1;
    });
  }
  ramps.forEach(([x, y, w, h], k) =>
    fill(x, y, w, h, (c) => {
      kind[c] = RAMP;
      level[c] = 0;
      rampOf[c] = k + 1;
    }),
  );
  for (const r of allRects(d, d.bridges)) {
    fill(...r, (c) => {
      if (kind[c] === WATER) kind[c] = BRIDGE;
    });
  }
  for (const r of allRects(d, d.landmark ? [...(d.blocks ?? []), d.landmark] : d.blocks)) fill(...r, (c) => (kind[c] = CITY));
  for (const r of allRects(d, d.forests)) fill(...r, (c) => (kind[c] = FOREST));

  // Cliffs, decided from the ground as it is now, then set all at once.
  const cliffs: number[] = [];
  for (let c = 0; c < cells; c++) {
    const x = c % width;
    const y = (c - x) / width;
    if (rampOf[c]) {
      const [rx, ry, w, h, side] = ramps[rampOf[c]! - 1]!;
      if (side === 'N' || side === 'S' ? x === rx || x === rx + w - 1 : y === ry || y === ry + h - 1) cliffs.push(c);
      continue;
    }
    if (!level[c] || kind[c] === MOUNTAIN || kind[c] === CITY) continue;
    for (const [dx, dy] of AROUND) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const n = ny * width + nx;
      if (!level[n] && !rampOf[n] && kind[n] !== MOUNTAIN && kind[n] !== CITY) {
        cliffs.push(c);
        break;
      }
    }
  }
  for (const c of cliffs) kind[c] = CLIFF;

  const rock = new Uint8Array(cells);
  const noBuild = new Uint8Array(cells);
  const stops = new Uint8Array(cells);
  let hasRough = false;
  for (let c = 0; c < cells; c++) {
    const k = kind[c]!;
    if (k === ROUGH) hasRough = true;
    if (k === GROUND || k === ROUGH) continue;
    noBuild[c] = k === RAMP || k === CLIFF ? NO_BUILD_SLOPE : k === BRIDGE ? NO_BUILD_BRIDGE : NO_BUILD_ROCK;
    if (k !== RAMP && k !== BRIDGE) rock[c] = 1;
    if (k === MOUNTAIN || k === CITY) stops[c] = 1;
  }
  return { width, height, kind, level, ramps, rampOf, rock, noBuild, stops, cover: near(stops, width, height, COVER_TILES), hasRough };
}

/** 1 on every tile with a marked tile at most r tiles away along both axes. */
function near(marked: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const rows = new Uint8Array(marked.length);
  const out = new Uint8Array(marked.length);
  for (let y = 0; y < height; y++) {
    let last = -r - 1;
    for (let x = 0; x < width + r; x++) {
      if (x < width && marked[y * width + x]) last = x;
      if (x >= r && x - r < width && x - last <= 2 * r) rows[y * width + x - r] = 1;
    }
  }
  for (let x = 0; x < width; x++) {
    let last = -r - 1;
    for (let y = 0; y < height + r; y++) {
      if (y < height && rows[y * width + x]) last = y;
      if (y >= r && y - r < height && y - last <= 2 * r) out[(y - r) * width + x] = 1;
    }
  }
  return out;
}

/** Ground that is flat but for these rectangles of rock (the stress test's map). */
export function flatGround(size: number, rocks: readonly Rect[]): Ground {
  return buildGround({ width: size, height: size, forests: rocks });
}
