import * as THREE from 'three';
import type { MapDef } from '../sim/catalog';
import { GRAIN, PAVED, STONE, TURF, groundMaterial, waterMaterial } from './ground';
import type { ModelMesh } from './kit';
import { fbm, mix, noise, smooth } from './noise';
import { buildScenery } from './scenery';
import { BRIDGE, CITY, CLIFF, MOUNTAIN, RAMP, ROUGH, WATER, allRects, flipsOf, type Ground } from '../sim/terrain';

/**
 * How a map's ground looks: its height at every spot, one mesh for the whole map with
 * painted surfaces (ground.ts), water, roads, and what stands on it (scenery.ts).
 * Only for the screen: the rules know two levels, not heights.
 */

/** How far a plateau rises above low ground (tiles). */
export const PLATEAU_HEIGHT = 2;
export const LAKE_DEPTH = 0.7;
/** Dots per tile of the painted ground. */
const PX = 5;
/** How far the ground goes on past the edge of the map (tiles). */
export const BEYOND = 60;

/** Height of the ground at every tile corner, for units to stand on, and with mountains and lake beds for drawing. */
export class Heights {
  private readonly walk: Float32Array;
  readonly shown: Float32Array;
  private readonly across: number;
  /** Where each tile corner is drawn: cliffs, shores and the feet of mountains run smoothly instead of in steps. */
  private readonly moved: Float32Array;

  constructor(readonly ground: Ground) {
    const { width, height, kind, level, rampOf, ramps } = ground;
    this.across = width + 1;
    this.walk = new Float32Array((width + 1) * (height + 1));
    this.shown = new Float32Array(this.walk.length);
    const deep = insideBy(ground, MOUNTAIN);
    this.moved = smoothedRims(ground);
    for (let y = 0; y <= height; y++) {
      for (let x = 0; x <= width; x++) {
        let low = false;
        let ramp = 0;
        let rock = true;
        let lake = true;
        let peak = Infinity;
        for (let k = 0; k < 4; k++) {
          const tx = x - (k & 1);
          const ty = y - (k >> 1);
          if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
          const c = ty * width + tx;
          if (rampOf[c]) ramp = rampOf[c]!;
          else if (!level[c]) low = true;
          if (kind[c] !== MOUNTAIN) rock = false;
          if (kind[c] !== WATER) lake = false;
          peak = Math.min(peak, deep[c]!);
        }
        const at = y * this.across + x;
        let h = low ? 0 : PLATEAU_HEIGHT;
        if (ramp && !low) {
          const [rx, ry, w, l, side] = ramps[ramp - 1]!;
          const up = side === 'N' ? (ry + l - y) / l : side === 'S' ? (y - ry) / l : side === 'W' ? (rx + w - x) / w : (x - rx) / w;
          h = PLATEAU_HEIGHT * Math.max(0, Math.min(1, up));
        }
        this.walk[at] = h;
        // Mountains climb from their rim, with uneven tops.
        const uneven = scatter(at);
        this.shown[at] = rock ? h + Math.min(peak, 7) * 0.9 + (uneven / 100) * 1.4 : lake ? -LAKE_DEPTH : h;
      }
    }
  }

  /** Height of the ground a unit stands on at (x, z), in tiles. */
  at(x: number, z: number): number {
    return this.between(this.walk, x, z);
  }

  /** Height of the ground as drawn at (x, z): also up a mountain and down in a lake. */
  shownAt(x: number, z: number): number {
    return this.between(this.shown, x, z);
  }

  private between(y: Float32Array, x: number, z: number): number {
    const { width, height } = this.ground;
    const tx = Math.max(0, Math.min(width - 1, Math.floor(x)));
    const tz = Math.max(0, Math.min(height - 1, Math.floor(z)));
    const fx = Math.max(0, Math.min(1, x - tx));
    const fz = Math.max(0, Math.min(1, z - tz));
    const o = tz * this.across + tx;
    const a = y[o]! + (y[o + 1]! - y[o]!) * fx;
    const b = y[o + this.across]! + (y[o + this.across + 1]! - y[o + this.across]!) * fx;
    return a + (b - a) * fz;
  }

  /** One mesh over the whole map; `uv` 0..1 from the map's top-left corner. With `flat`, without mountains and lake beds. */
  geometry(flat: boolean): THREE.BufferGeometry {
    const { width, height } = this.ground;
    const y = flat ? this.walk : this.shown;
    const pos: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i < y.length; i++) {
      const cx = this.moved[i * 2]!;
      const cz = this.moved[i * 2 + 1]!;
      pos.push(cx, y[i]!, cz);
      uv.push(cx / width, cz / height);
    }
    const index: number[] = [];
    if (!flat) this.beyond(pos, uv, index, y);
    for (let z0 = 0; z0 < height; z0 += FLAT_BLOCK) {
      for (let x0 = 0; x0 < width; x0 += FLAT_BLOCK) {
        const x1 = Math.min(width, x0 + FLAT_BLOCK);
        const z1 = Math.min(height, z0 + FLAT_BLOCK);
        if (this.isFlat(y, x0, z0, x1, z1)) this.fan(index, x0, z0, x1, z1);
        else this.tiles(index, y, x0, z0, x1, z1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  /** Goes on past the map's edge at the height it has there. */
  private beyond(pos: number[], uv: number[], index: number[], y: Float32Array): void {
    const { width, height } = this.ground;
    const rim: [number, number, number, number][] = [];
    for (let x = 0; x <= width; x++) rim.push([x, 0, 0, -1]);
    rim.push([width, 0, 1, -1]);
    for (let z = 0; z <= height; z++) rim.push([width, z, 1, 0]);
    rim.push([width, height, 1, 1]);
    for (let x = width; x >= 0; x--) rim.push([x, height, 0, 1]);
    rim.push([0, height, -1, 1]);
    for (let z = height; z >= 0; z--) rim.push([0, z, -1, 0]);
    rim.push([0, 0, -1, -1]);
    const first = pos.length / 3;
    rim.forEach(([x, z, ox, oz], k) => {
      const at = z * this.across + x;
      const [ax, az] = [x + ox * BEYOND, z + oz * BEYOND];
      pos.push(x, y[at]!, z, ax, y[at]!, az);
      // Its colours are those inside the edge, mirrored.
      uv.push(x / width, z / height, (x - ox * BEYOND) / width, (z - oz * BEYOND) / height);
      const o = first + k * 2;
      const next = first + ((k + 1) % rim.length) * 2;
      index.push(o, next, o + 1, next, next + 1, o + 1);
    });
  }

  /** Whether all corners of a block have the same height. */
  private isFlat(y: Float32Array, x0: number, z0: number, x1: number, z1: number): boolean {
    const h = y[z0 * this.across + x0]!;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (y[z * this.across + x] !== h) return false;
    return true;
  }

  /** Two triangles for each tile of a block. */
  private tiles(index: number[], y: Float32Array, x0: number, z0: number, x1: number, z1: number): void {
    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        const a = z * this.across + x;
        const b = a + 1;
        const c = a + this.across;
        const d = c + 1;
        // Split along the diagonal that keeps corners of cliffs from folding.
        if (Math.abs(y[a]! - y[d]!) <= Math.abs(y[b]! - y[c]!)) index.push(a, c, d, a, d, b);
        else index.push(a, c, b, b, c, d);
      }
    }
  }

  /** A flat block as a fan round its middle. It keeps every corner along its edge, so it meets its neighbours without gaps. */
  private fan(index: number[], x0: number, z0: number, x1: number, z1: number): void {
    const at = (x: number, z: number): number => z * this.across + x;
    const mid = at((x0 + x1) >> 1, (z0 + z1) >> 1);
    const rim: number[] = [];
    for (let z = z0; z < z1; z++) rim.push(at(x0, z));
    for (let x = x0; x < x1; x++) rim.push(at(x, z1));
    for (let z = z1; z > z0; z--) rim.push(at(x1, z));
    for (let x = x1; x > x0; x--) rim.push(at(x, z0));
    for (let k = 0; k < rim.length; k++) index.push(mid, rim[k]!, rim[(k + 1) % rim.length]!);
  }
}

/** Tile corners (x and z of each) with the rims between cliffs, mountains, water and the rest smoothed, so that slanted ones don't run in steps. */
function smoothedRims(g: Ground): Float32Array {
  const { width, height, kind } = g;
  const across = width + 1;
  const group = (x: number, y: number): number => {
    const k = kind[y * width + x]!;
    return k === CLIFF ? 1 : k === MOUNTAIN ? 2 : k === WATER ? 3 : 0;
  };
  let at = new Float32Array(across * (height + 1) * 2);
  for (let i = 0; i < at.length / 2; i++) at.set([i % across, Math.floor(i / across)], i * 2);
  // The rim corners next to each rim corner.
  const beside = new Map<number, number[]>();
  const join = (a: number, b: number): void => {
    for (const [p, q] of [[a, b], [b, a]] as const) beside.set(p, [...(beside.get(p) ?? []), q]);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const here = group(x, y);
      const c = y * across + x;
      if (x + 1 < width && group(x + 1, y) !== here) join(c + 1, c + 1 + across);
      if (y + 1 < height && group(x, y + 1) !== here) join(c + across, c + across + 1);
    }
  }
  // Straight things keep their corners.
  for (let c = 0; c < kind.length; c++) {
    if (kind[c] !== BRIDGE && kind[c] !== RAMP && kind[c] !== CITY) continue;
    const o = Math.floor(c / width) * across + (c % width);
    for (const k of [o, o + 1, o + across, o + across + 1]) beside.delete(k);
  }
  for (let round = 0; round < 4; round++) {
    const next = at.slice();
    for (const [i, others] of beside) {
      if (others.length < 2) continue;
      for (const a of [0, 1]) {
        const mean = others.reduce((sum, o) => sum + at[o * 2 + a]!, 0) / others.length;
        const home = a ? Math.floor(i / across) : i % across;
        next[i * 2 + a] = Math.max(home - 0.45, Math.min(home + 0.45, mix(at[i * 2 + a]!, mean, 0.6)));
      }
    }
    at = next;
  }
  // Where a tile got folded over, its corners go back toward where they were.
  const wide = (a: number, b: number, c: number): number => (at[b * 2]! - at[a * 2]!) * (at[c * 2 + 1]! - at[a * 2 + 1]!) - (at[c * 2]! - at[a * 2]!) * (at[b * 2 + 1]! - at[a * 2 + 1]!);
  for (let round = 0, folded = true; folded && round < 12; round++) {
    folded = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const a = y * across + x;
        const [b, c, d] = [a + 1, a + across + 1, a + across];
        if (Math.min(wide(a, b, c), wide(b, c, d), wide(c, d, a), wide(d, a, b)) > 0.05) continue;
        folded = true;
        for (const i of [a, b, c, d]) {
          at[i * 2] = mix(at[i * 2]!, i % across, 0.5);
          at[i * 2 + 1] = mix(at[i * 2 + 1]!, Math.floor(i / across), 0.5);
        }
      }
    }
  }
  return at;
}

/** For each tile of a kind, how many tiles it is in from the edge of its patch (0 for others). */
export function insideBy(g: Ground, kind: number): Uint8Array {
  const out = new Uint8Array(g.kind.length);
  const { width, height } = g;
  for (let c = 0; c < out.length; c++) if (g.kind[c] === kind) out[c] = 255;
  // Two sweeps give the distance to the nearest tile of another kind; the map's edge doesn't count as one.
  const relax = (c: number, x: number, y: number, dx: number, dy: number): void => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < width && ny < height) out[c] = Math.min(out[c]!, out[ny * width + nx]! + 1);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = y * width + x;
      if (!out[c]) continue;
      relax(c, x, y, -1, 0);
      relax(c, x, y, 0, -1);
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const c = y * width + x;
      if (!out[c]) continue;
      relax(c, x, y, 1, 0);
      relax(c, x, y, 0, 1);
    }
  }
  return out;
}

/** Height of the lakes' surface, a little below the low ground. */
export const WATER_LEVEL = -0.25;

/** Flat ground is drawn in blocks this many tiles wide, to save triangles. */
const FLAT_BLOCK = 8;

/** A number from 0 to 99 for tile c that looks random but is always the same. */
export function scatter(c: number): number {
  let n = Math.imul(c ^ (c >>> 7), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  return ((n ^ (n >>> 13)) >>> 0) % 100;
}

/** Two colours that the ground of a kind wanders between. */
type Pair = readonly [number, number];

/** How a map's places look, by the `look` in its file. */
export interface Place {
  low: Pair;
  high: Pair;
  /** The surfaces of low and high open ground. */
  on: readonly [number, number];
  /** Worn spots: near roads, cliffs and fields. */
  dirt: Pair;
  rough: Pair;
  rock: Pair;
  cliff: Pair;
  ramp: Pair;
  /** The bottom of lakes, and the water over it. */
  bed: Pair;
  water: number;
  paved: Pair;
  /** The sun, and the light of the sky. */
  sun: number;
  sky: number;
}

const STREET: Pair = [0x3f4247, 0x54575b];
const WALK: Pair = [0x8f8d86, 0xa3a199];

const SNOW: Place = {
  low: [0x7d8a78, 0xa9b3b0],
  high: [0xccd6de, 0xe2e9ee],
  on: [TURF, GRAIN],
  dirt: [0x7a6c5c, 0x8f8272],
  rough: [0x6f6456, 0x8d8070],
  rock: [0x7f868d, 0xb9c2c8],
  cliff: [0x6d6862, 0x8a857e],
  ramp: [0x9a8c78, 0xb5a892],
  bed: [0x4a5a58, 0x5d6a62],
  water: 0x2c5f7c,
  paved: [0x565a5f, 0x676b70],
  sun: 0xfff6ec,
  sky: 0xc6d9f4,
};
const PLACES: Record<string, Place> = {
  snow: SNOW,
  desert: {
    low: [0xc79c5e, 0xd9b67c],
    high: [0xe2c48c, 0xefd8a6],
    on: [GRAIN, GRAIN],
    dirt: [0xa87c4a, 0xb98c58],
    rough: [0x8a6a48, 0xa17c54],
    rock: [0x94694a, 0xb28560],
    cliff: [0x96603a, 0xb87c4e],
    ramp: [0xb5894f, 0xc79a60],
    bed: [0x8a7a50, 0x9a8a5c],
    water: 0x2f7f86,
    paved: [0x77706a, 0x857d74],
    sun: 0xffe2b4,
    sky: 0xdfe4ea,
  },
  canyon: {
    low: [0xb07a4c, 0xc8935f],
    high: [0x7e9148, 0x9ba65c],
    on: [GRAIN, TURF],
    dirt: [0x94623e, 0xa8744a],
    rough: [0x7a5238, 0x946444],
    rock: [0x92553a, 0xb06c48],
    cliff: [0x9a4f30, 0xbc6a40],
    ramp: [0xa8744a, 0xbd8856],
    bed: [0x5c6248, 0x6e7050],
    water: 0x27707c,
    paved: [0x6c655e, 0x7c736a],
    sun: 0xffe4ba,
    sky: 0xd8e2ec,
  },
  pine: {
    low: [0x55703a, 0x728a4c],
    high: [0xd9e2e2, 0xf2f5f6],
    on: [TURF, GRAIN],
    dirt: [0x6e5c42, 0x826e50],
    rough: [0x5c5642, 0x726a50],
    rock: [0x5f6a5c, 0x7e8878],
    cliff: [0x67625a, 0x837e74],
    ramp: [0x857a60, 0x9a8f74],
    bed: [0x3f5048, 0x51604f],
    water: 0x255468,
    paved: [0x5d6063, 0x6c6f70],
    sun: 0xffecca,
    sky: 0xd4e2ee,
  },
  city: {
    low: [0x64803f, 0x86994f],
    high: [0xa7ac64, 0xbdbc78],
    on: [TURF, TURF],
    dirt: [0x7d6a4e, 0x927e5e],
    rough: [0x6d6450, 0x857a62],
    rock: [0x74777a, 0x92958f],
    cliff: [0x726a5e, 0x918777],
    ramp: [0x9c8a6a, 0xb09e7c],
    bed: [0x4c5c50, 0x5f6c58],
    water: 0x1f6484,
    paved: [0x5f6266, 0x707377],
    sun: 0xffe9c4,
    sky: 0xd6e4f0,
  },
  // Dark lava ground with moss, round a crater.
  ash: {
    low: [0x4f4a46, 0x6b645c],
    high: [0x6f7a4a, 0x8a9258],
    on: [GRAIN, TURF],
    dirt: [0x3e3936, 0x524a44],
    rough: [0x5e4436, 0x745442],
    rock: [0x3f3c3c, 0x5a5555],
    cliff: [0x4a3a34, 0x6a5046],
    ramp: [0x6e6256, 0x857768],
    bed: [0x5a6a58, 0x6c7c62],
    water: 0x2a8f8a,
    paved: [0x5a5a5c, 0x6a6a6c],
    sun: 0xffdcb8,
    sky: 0xd2d6e2,
  },
  // Wet green lowland.
  delta: {
    low: [0x4c7a3c, 0x6f9a48],
    high: [0x8fa04c, 0xaab45e],
    on: [TURF, TURF],
    dirt: [0x7a6240, 0x8f7650],
    rough: [0x5f5a3a, 0x787048],
    rock: [0x6a7068, 0x889084],
    cliff: [0x7a6a50, 0x988464],
    ramp: [0xa08c66, 0xb49f78],
    bed: [0x6a6440, 0x7c754c],
    water: 0x2f6f6a,
    paved: [0x66686a, 0x77797a],
    sun: 0xfff0d0,
    sky: 0xd0e4f2,
  },
  // Fallen leaves and dry grass.
  autumn: {
    low: [0x8a7a40, 0xa8904c],
    high: [0xb08a48, 0xc49c56],
    on: [TURF, TURF],
    dirt: [0x74583a, 0x8a6a48],
    rough: [0x6a5238, 0x826646],
    rock: [0x74706a, 0x949088],
    cliff: [0x78685a, 0x968272],
    ramp: [0x9c845e, 0xb29a72],
    bed: [0x545840, 0x666a4c],
    water: 0x2a5e7a,
    paved: [0x5e6064, 0x6f7175],
    sun: 0xffdfae,
    sky: 0xdce2ee,
  },
};

export function placeOf(map: MapDef): Place {
  return PLACES[map.shapes.look] ?? SNOW;
}

const rgb = (hex: number): [number, number, number] => [hex >> 16, (hex >> 8) & 255, hex & 255];
const css = ([a, b]: Pair): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, k) => (v + y[k]!) >> 1).join(',')})`;
};

/** The colour of a kind of tile, low and high. */
function pairOf(place: Place, kind: number, level: number): Pair {
  switch (kind) {
    case ROUGH:
      return place.rough;
    case MOUNTAIN:
      return place.rock;
    case WATER:
      return place.bed;
    case CITY:
    case BRIDGE:
      return place.paved;
    case CLIFF:
      return place.cliff;
    case RAMP:
      return place.ramp;
    default:
      return level ? place.high : place.low;
  }
}

/** Paints the ground from above for the minimap, one dot to a tile. */
export function paintGround(map: MapDef, canvas: HTMLCanvasElement): void {
  const { width, height, ground, shapes } = map;
  const place = placeOf(map);
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  const paint = (pick: (kind: number) => boolean): void => {
    for (let c = 0; c < ground.kind.length; c++) {
      const kind = ground.kind[c]!;
      if (!pick(kind)) continue;
      const x = c % width;
      g.fillStyle = kind === WATER ? `#${place.water.toString(16).padStart(6, '0')}` : css(pairOf(place, kind, ground.level[c]!));
      g.fillRect(x, (c - x) / width, 1, 1);
    }
  };
  paint(() => true);
  // Streets and roads, then once more whatever they must not cover.
  g.fillStyle = css(place.paved);
  for (const [x, y, w, h] of allRects(shapes, shapes.paved)) g.fillRect(x, y, w, h);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#55585c';
  g.lineWidth = 4;
  for (const road of roadsOf(map)) {
    g.beginPath();
    for (const [x, y] of road) g.lineTo(x, y);
    g.stroke();
  }
  paint((kind) => kind !== 0 && kind !== CITY && kind !== BRIDGE);
  g.fillStyle = '#8a7350';
  for (const f of map.fields) {
    g.beginPath();
    g.arc(f.x + 0.5, f.y + 0.5, f.radius + 0.5, 0, Math.PI * 2);
    g.fill();
  }
}

type Path = [number, number][];

/** All roads of a map with their copies. */
function roadsOf(map: MapDef): Path[] {
  const { width, height, shapes } = map;
  return (shapes.roads ?? []).flatMap((road) => flipsOf(shapes).map(([across, down]): Path => road.map(([x, y]) => [across ? width - x : x, down ? height - y : y])));
}

/** How near a road each tile's middle is, in tiles (9 when farther). */
function toRoads(map: MapDef): Float32Array {
  const { width, height } = map;
  const out = new Float32Array(width * height).fill(9);
  for (const road of roadsOf(map)) {
    for (let k = 0; k + 1 < road.length; k++) {
      const [[ax, ay], [bx, by]] = [road[k]!, road[k + 1]!];
      const [dx, dy] = [bx - ax, by - ay];
      const long = dx * dx + dy * dy || 1;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - 9)); y < Math.min(height, Math.max(ay, by) + 9); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - 9)); x < Math.min(width, Math.max(ax, bx) + 9); x++) {
          const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / long));
          const c = y * width + x;
          out[c] = Math.min(out[c]!, Math.hypot(ax + dx * t - x - 0.5, ay + dy * t - y - 0.5));
        }
      }
    }
  }
  return out;
}

/** How far each tile is from the nearest one that `is`, in tiles, up to 6. */
function away(g: Ground, is: (kind: number) => boolean): Float32Array {
  const { width, height, kind } = g;
  const out = new Float32Array(kind.length);
  for (let c = 0; c < out.length; c++) out[c] = is(kind[c]!) ? 0 : 6;
  for (let round = 0; round < 2; round++) {
    const back = round === 1;
    for (let n = 0; n < out.length; n++) {
      const c = back ? out.length - 1 - n : n;
      const x = c % width;
      const y = (c - x) / width;
      const s = back ? 1 : -1;
      for (const [dx, dy, far] of [[s, 0, 1], [0, s, 1], [s, s, 1.41], [-s, s, 1.41]] as const) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) out[c] = Math.min(out[c]!, out[ny * width + nx]! + far);
      }
    }
  }
  return out;
}

/** Blends every dot with its neighbours, so that edges aren't jagged. */
function soften(data: Uint8Array, w: number, h: number): void {
  const from = data.slice();
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const o = (y * w + x) * 4;
      for (let k = o; k < o + 4; k++) data[k] = (from[k]! * 4 + (from[k - 4]! + from[k + 4]! + from[k - w * 4]! + from[k + w * 4]!) * 2 + from[k - w * 4 - 4]! + from[k - w * 4 + 4]! + from[k + w * 4 - 4]! + from[k + w * 4 + 4]!) >> 4;
    }
  }
}

/** The two pictures the ground is painted with: its colours, and the share of each surface. */
interface Pictures {
  colours: THREE.DataTexture;
  parts: THREE.DataTexture;
}

function groundPictures(map: MapDef): Pictures {
  const [w, h] = [map.width * PX, map.height * PX];
  const { colours, parts } = paintDots(map, 0, 0, w, h);
  const texture = (data: Uint8Array, space: THREE.ColorSpace): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, w, h);
    t.colorSpace = space;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return { colours: texture(colours, THREE.SRGBColorSpace), parts: texture(parts, THREE.NoColorSpace) };
}

/** Paints the tiles of a part of the map again, after its ground changed. */
function repaint(map: MapDef, pictures: Pictures, x: number, y: number, wide: number, high: number): void {
  const across = map.width * PX;
  const [x0, y0] = [Math.max(0, x) * PX, Math.max(0, y) * PX];
  const [w, h] = [Math.min(map.width, x + wide) * PX - x0, Math.min(map.height, y + high) * PX - y0];
  const fresh = paintDots(map, x0, y0, w, h);
  for (const name of ['colours', 'parts'] as const) {
    const data = pictures[name].image.data as Uint8Array;
    // Not its outermost dots, which were blended with nothing.
    for (let n = 1; n < h - 1; n++) data.set(fresh[name].subarray((n * w + 1) * 4, (n * w + w - 1) * 4), ((y0 + n) * across + x0 + 1) * 4);
    pictures[name].needsUpdate = true;
  }
}

/** The dots of both pictures, `w` by `h` of them from (x0, y0) on. */
function paintDots(map: MapDef, x0: number, y0: number, w: number, h: number): { colours: Uint8Array; parts: Uint8Array } {
  const { width, height, ground, shapes } = map;
  const place = placeOf(map);
  const colours = new Uint8Array(w * h * 4);
  const parts = new Uint8Array(w * h * 4);
  const paved = new Uint8Array(width * height);
  for (const [x, y, rw, rh] of allRects(shapes, shapes.paved)) for (let ty = y; ty < y + rh; ty++) paved.fill(1, ty * width + x, ty * width + x + rw);
  const road = toRoads(map);
  const steep = away(ground, (k) => k === CLIFF || k === MOUNTAIN);
  const shore = away(ground, (k) => k === WATER);
  // Slow noise is worked out once per tile and blended in between.
  const across = width + 1;
  const slow = (make: (x: number, y: number) => number): ((x: number, y: number) => number) => {
    const at = new Float32Array(across * (height + 1));
    for (let y = 0; y <= height; y++) for (let x = 0; x <= width; x++) at[y * across + x] = make(x, y);
    return (x, y) => {
      const [tx, ty] = [Math.min(width - 1, x | 0), Math.min(height - 1, y | 0)];
      const [u, v] = [x - tx, y - ty];
      const o = ty * across + tx;
      return (at[o]! * (1 - u) + at[o + 1]! * u) * (1 - v) + (at[o + across]! * (1 - u) + at[o + across + 1]! * u) * v;
    };
  };
  /** Values of tiles, blended between their middles. */
  const between = (of: Float32Array): ((x: number, y: number) => number) =>
    slow((x, y) => {
      let sum = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) sum += of[Math.max(0, Math.min(height - 1, y - dy)) * width + Math.max(0, Math.min(width - 1, x - dx))]!;
      return sum / 4;
    });
  const bendX = slow((x, y) => (noise(x * 0.45, y * 0.45, 3) - 0.5) * 1.5);
  const bendY = slow((x, y) => (noise(x * 0.45, y * 0.45, 4) - 0.5) * 1.5);
  const patch = slow((x, y) => smooth(0.3, 0.7, fbm(x * 0.09, y * 0.09, 3, 5)));
  const spots = slow((x, y) => fbm(x * 0.24, y * 0.24, 3, 8));
  const [nearRoad, nearSteep, nearShore] = [between(road), between(steep), between(shore)];
  const share = [0, 0, 0, 0];
  const c = [0, 0, 0];
  const pairs = new Map<Pair, [number[], number[]]>();
  const tint = (pair: Pair, t: number, much: number): void => {
    let p = pairs.get(pair);
    if (!p) pairs.set(pair, (p = [rgb(pair[0]), rgb(pair[1])]));
    for (let k = 0; k < 3; k++) c[k] = mix(c[k]!, mix(p[0][k]!, p[1][k]!, t), much);
  };
  const surface = (which: number, much: number): void => {
    for (let k = 0; k < 4; k++) share[k] = mix(share[k]!, k === which ? 1 : 0, much);
  };
  const straight = (kind: number): boolean => kind === CITY || kind === BRIDGE;
  const town = between(away(ground, (k) => k === CITY));
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const [x, y] = [(x0 + px + 0.5) / PX, (y0 + py + 0.5) / PX];
      const here = (y | 0) * width + (x | 0);
      // Edges between kinds wander a little, except those of things people built.
      const bx = Math.max(0, Math.min(width - 1, (x + bendX(x, y) + (noise(x * 2.3, y * 2.3, 6) - 0.5) * 1.1) | 0));
      const by = Math.max(0, Math.min(height - 1, (y + bendY(x, y) + (noise(x * 2.3, y * 2.3, 7) - 0.5) * 1.1) | 0));
      const there = by * width + bx;
      let at = here;
      if (!paved[here] && !straight(ground.kind[here]!) && !straight(ground.kind[there]!) && !paved[there] && (ground.level[here] === ground.level[there] || ground.kind[here] === RAMP || ground.kind[there] === RAMP) && ground.kind[here] !== CLIFF) at = there;
      const kind = ground.kind[at]!;
      const p = patch(x, y);
      const s = spots(x, y);
      const open = kind === 0 || kind === 5;
      share.fill(0);
      const level = ground.level[at]!;
      tint(pairOf(place, kind, level), open ? p : s, 1);
      share[open ? place.on[level]! : kind === WATER ? GRAIN : kind === CITY || kind === BRIDGE ? PAVED : kind === RAMP ? GRAIN : STONE] = 1;
      if (paved[at]) {
        // Streets of asphalt, with pavements round the blocks.
        const walk = town(x, y) < 1.75 ? 1 : 0;
        tint(walk ? WALK : STREET, s, 1);
        surface(walk ? PAVED : GRAIN, 1);
      } else if (open) {
        // Bare earth here and there, by the roads, and gravel under cliffs.
        const worn = Math.max(smooth(0.6, 0.72, s) * 0.75, smooth(4.6, 2.3, nearRoad(x, y) + (s - 0.5) * 3) * 0.85);
        tint(place.dirt, p, worn);
        surface(GRAIN, worn);
        const under = smooth(2.4, 0.8, nearSteep(x, y) + (s - 0.5) * 2.4);
        tint(place.cliff, s, under * 0.7);
        surface(STONE, under * 0.85);
        const wet = smooth(2.6, 0.7, nearShore(x, y) + (s - 0.5) * 2);
        tint(place.bed, 1, wet * 0.75);
        surface(GRAIN, wet * 0.8);
      }
      // The feet of cliffs lie in shade.
      const shade = (kind === CLIFF || kind === MOUNTAIN ? 1 : 1 - 0.2 * smooth(2.2, 0.4, nearSteep(x, y))) * (0.93 + s * 0.14);
      const o = (py * w + px) * 4;
      for (let k = 0; k < 3; k++) colours[o + k] = Math.min(255, c[k]! * shade);
      colours[o + 3] = 255;
      for (let k = 0; k < 4; k++) parts[o + k] = share[k]! * 255;
    }
  }
  soften(colours, w, h);
  soften(parts, w, h);
  // Salvage fields: scrap trodden into the ground.
  for (const f of map.fields) {
    const reach = f.radius + 1.6;
    for (let py = Math.max(0, Math.floor((f.y - reach) * PX) - y0); py < Math.min(h, (f.y + 1 + reach) * PX - y0); py++) {
      for (let px = Math.max(0, Math.floor((f.x - reach) * PX) - x0); px < Math.min(w, (f.x + 1 + reach) * PX - x0); px++) {
        const [x, y] = [(x0 + px + 0.5) / PX, (y0 + py + 0.5) / PX];
        const much = smooth(reach, f.radius - 0.4, Math.hypot(x - f.x - 0.5, y - f.y - 0.5) + (spots(x, y) - 0.5) * 3);
        const o = (py * w + px) * 4;
        const rust = [0x6b, 0x52, 0x3e];
        const grit = 0.75 + noise(x * 3, y * 3, 17) * 0.5;
        for (let k = 0; k < 3; k++) colours[o + k] = mix(colours[o + k]!, rust[k]! * grit, much * 0.9);
        for (let k = 0; k < 4; k++) parts[o + k] = mix(parts[o + k]!, k === STONE ? 255 : 0, much);
      }
    }
  }
  return { colours, parts };
}

/** What `buildLandscape` made. */
export interface Landscape {
  /** Everything. */
  group: THREE.Group;
  /** Grass, pebbles and the like, too small to see from far away. */
  small: THREE.Group;
  /** Trees and rocks, which have a simple version. */
  plants: ModelMesh[];
  /** The same for what is in `small`. */
  pebbles: ModelMesh[];
  ground: THREE.Material;
  /** Shows the map again after bridge `k` fell: `map` has water where it stood. */
  dropBridge: (k: number, map: MapDef, heights: Heights) => void;
}

/** The map's ground as 3D objects: ground, water, roads and scenery. `casters` get those that throw shadows. */
export function buildLandscape(map: MapDef, heights: Heights, casters: THREE.Object3D[]): Landscape {
  const group = new THREE.Group();
  const pictures = groundPictures(map);
  const material = groundMaterial(pictures.colours, pictures.parts, map.width, map.height);
  material.addEventListener('dispose', () => pictures.parts.dispose());
  const ground = new THREE.Mesh(heights.geometry(false), material);
  ground.receiveShadow = true;
  group.add(ground);
  const place = placeOf(map);
  let water: THREE.Mesh | null = null;
  if (map.ground.kind.includes(WATER)) {
    water = new THREE.Mesh(waterSheet(map), waterMaterial(place.water));
    water.receiveShadow = true;
    group.add(water);
  }
  const roads = buildRoads(map, heights);
  if (roads) group.add(roads);
  const marks = buildStreetMarks(map, heights);
  if (marks) group.add(marks);
  const small = new THREE.Group();
  const { plants, pebbles, bridges } = buildScenery(map, heights, group, small, casters);
  group.add(small);
  const dropBridge = (k: number, now: MapDef, high: Heights): void => {
    const change = (mesh: THREE.Mesh, to: THREE.BufferGeometry): void => {
      mesh.geometry.dispose();
      mesh.geometry = to;
    };
    change(ground, high.geometry(false));
    if (water) change(water, waterSheet(now));
    const strips = roads && roadStrips(now, high);
    if (strips) change(roads, strips);
    bridges[k]!.visible = false;
    const [x, y, w, h] = allRects(map.shapes, map.shapes.bridges)[k]!;
    repaint(now, pictures, x - 5, y - 5, w + 10, h + 10);
  };
  return { group, small, plants, pebbles, ground: material, dropBridge };
}

/** The water's surface, a little wider than the lakes so that it meets the shore, with how deep it is at each corner (0..1). */
function waterSheet(map: MapDef): THREE.BufferGeometry {
  const { width, height, kind } = map.ground;
  const inside = insideBy(map.ground, WATER);
  const pos: number[] = [];
  const deep: number[] = [];
  const index: number[] = [];
  const known = new Map<number, number>();
  const tile = (x: number, z: number): number => inside[Math.max(0, Math.min(height - 1, z)) * width + Math.max(0, Math.min(width - 1, x))]!;
  // Outside the map it goes on, over the same ground as inside its edge.
  const corner = (x: number, z: number): number => {
    const key = (z + 200) * 2000 + x + 200;
    let k = known.get(key);
    if (k === undefined) {
      known.set(key, (k = pos.length / 3));
      pos.push(x, WATER_LEVEL, z);
      deep.push(Math.min(1, (tile(x - 1, z - 1) + tile(x, z - 1) + tile(x - 1, z) + tile(x, z)) / 4 / 5));
    }
    return k;
  };
  const wet = (x: number, z: number): boolean => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (tile(x + dx, z + dz)) return true;
    return false;
  };
  const quad = (x: number, z: number, w: number, d: number): void => {
    const [a, b, c, e] = [corner(x, z), corner(x, z + d), corner(x + w, z), corner(x + w, z + d)];
    index.push(a, b, c, c, b, e);
  };
  for (let z = 0; z < height; z++) for (let x = 0; x < width; x++) if (kind[z * width + x] === WATER || wet(x, z)) quad(x, z, 1, 1);
  for (let x = 0; x < width; x++) {
    if (wet(x, 0)) quad(x, -BEYOND, 1, BEYOND);
    if (wet(x, height - 1)) quad(x, height, 1, BEYOND);
  }
  for (let z = 0; z < height; z++) {
    if (wet(0, z)) quad(-BEYOND, z, BEYOND, 1);
    if (wet(width - 1, z)) quad(width, z, BEYOND, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Half the width of a road, and how many tiles of it one picture shows. */
const ROAD_HALF = 2.2;
const ROAD_COVERS = 8;
/** Over how many points (about a tile each) a road's end fades into the ground. */
const ROAD_FADES = 4;
/** Ends of roads this close (tiles) are one road. */
const ROAD_JOINS = 2.5;

/** A strip of asphalt along each road, lying on the ground. It stops where the ground can't be driven on. */
function buildRoads(map: MapDef, heights: Heights): THREE.Mesh | null {
  const g = roadStrips(map, heights);
  if (!g) return null;
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: roadPicture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  mesh.receiveShadow = true;
  // Before everything else that is see-through.
  mesh.renderOrder = -1;
  return mesh;
}

function roadStrips(map: MapDef, heights: Heights): THREE.BufferGeometry | null {
  const roads = roadsOf(map);
  if (roads.length === 0) return null;
  const { width, height, kind } = map.ground;
  const pos: number[] = [];
  const uv: number[] = [];
  const shade: number[] = [];
  const index: number[] = [];
  // Where the end of one road meets another, such as its mirrored half, they carry on into each other.
  const joined = (road: Path, end: Path[number]): boolean =>
    roads.some((other) => other !== road && [other[0]!, other.at(-1)!].some(([x, z]) => Math.hypot(x - end[0], z - end[1]) < ROAD_JOINS));
  for (const road of roads) {
    let along = 0;
    let last = -1;
    const points = rounded(road);
    const [startsOn, endsOn] = [joined(road, road[0]!), joined(road, road.at(-1)!)];
    const open = points.map(([x, z]) => {
      const on = x >= 0 && z >= 0 && x < width && z < height ? kind[Math.floor(z) * width + Math.floor(x)]! : 0;
      return on !== WATER && on !== CLIFF && on !== MOUNTAIN && on !== CITY;
    });
    /** How many points it goes on for, before or after point k. */
    const goesOn = (k: number, step: number): number => {
      let n = 0;
      while (n < ROAD_FADES && open[k + (n + 1) * step]) n++;
      const next = k + (n + 1) * step;
      return (next < 0 && startsOn) || (next >= points.length && endsOn) ? ROAD_FADES : n;
    };
    points.forEach(([x, z], k) => {
      const [px, pz] = points[Math.max(0, k - 1)]!;
      const [nx, nz] = points[Math.min(points.length - 1, k + 1)]!;
      along += Math.hypot(x - px, z - pz);
      if (!open[k]) {
        last = -1;
        return;
      }
      // It wears away at its ends.
      const there = Math.min(goesOn(k, -1), goesOn(k, 1)) / ROAD_FADES;
      const long = Math.hypot(nx - px, nz - pz) || 1;
      const [sx, sz] = [-(nz - pz) / long, (nx - px) / long];
      const first = pos.length / 3;
      // Five across, so that it bends with the ground.
      for (let n = -2; n <= 2; n++) {
        const [ax, az] = [x + (sx * n * ROAD_HALF) / 2, z + (sz * n * ROAD_HALF) / 2];
        pos.push(ax, heights.at(ax, az) + 0.03, az);
        uv.push((n + 2) / 4, along / ROAD_COVERS);
        shade.push(1, 1, 1, there);
      }
      if (last >= 0) for (let n = 0; n < 4; n++) index.push(last + n, last + n + 1, first + n, last + n + 1, first + n + 1, first + n);
      last = first;
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Marks on the streets of a city: crossings from corner to corner of its blocks and a dashed line between them. */
function buildStreetMarks(map: MapDef, heights: Heights): THREE.Mesh | null {
  const streets = allRects(map.shapes, map.shapes.paved);
  const blocks = allRects(map.shapes, map.shapes.blocks);
  if (streets.length === 0 || blocks.length === 0) return null;
  const pos: number[] = [];
  const shade: number[] = [];
  const quad = (x: number, z: number, w: number, d: number, light: number): void => {
    const y = heights.at(x, z) + 0.025;
    const [a, b, c, e] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    pos.push(a, y, c, a, y, e, b, y, c, b, y, c, a, y, e, b, y, e);
    for (let k = 0; k < 6; k++) shade.push(light, light, light);
  };
  const WALK_WIDE = 1.7;
  blocks.forEach(([x, z, w, d]) => {
    // The next block to the right and below, up to twelve tiles away.
    for (const across of [true, false]) {
      const [end, side, long] = across ? [x + w, z, d] : [z + d, x, w];
      const next = blocks
        .filter(([bx, bz]) => (across ? bz === z && bx > x : bx === x && bz > z))
        .map(([bx, bz]) => (across ? bx : bz))
        .sort((a, b) => a - b)[0];
      if (next === undefined || next - end < 3 || next - end > 14) continue;
      const mark = (along: number, off: number, l: number, t: number, light: number): void => (across ? quad(along, side + off, l, t, light) : quad(side + off, along, t, l, light));
      const [from, to] = [end + WALK_WIDE, next - WALK_WIDE];
      for (const off of [0.6, long - 0.6]) for (let a = from + 0.25; a < to; a += 0.62) mark(a, off, 0.32, 1.3, 0.72);
      const mid = (end + next) / 2;
      for (let off = 2.2; off < long - 1.8; off += 1.4) mark(mid, off, 0.12, 0.8, 0.66);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  mesh.receiveShadow = true;
  mesh.renderOrder = -2;
  return mesh;
}

/** A path with its corners cut round, and a point about every tile. */
function rounded(road: Path): Path {
  let p = road;
  for (let round = 0; round < 3; round++) {
    const next: Path = [p[0]!];
    for (let k = 0; k + 1 < p.length; k++) {
      const [[ax, az], [bx, bz]] = [p[k]!, p[k + 1]!];
      // On long stretches only the ends are cut.
      const cut = Math.min(0.25, 5 / (Math.hypot(bx - ax, bz - az) || 1));
      if (k > 0) next.push([mix(ax, bx, cut), mix(az, bz, cut)]);
      if (k + 2 < p.length) next.push([mix(bx, ax, cut), mix(bz, az, cut)]);
    }
    next.push(p.at(-1)!);
    p = next;
  }
  const out: Path = [p[0]!];
  for (let k = 0; k + 1 < p.length; k++) {
    const [[ax, az], [bx, bz]] = [p[k]!, p[k + 1]!];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let n = 1; n <= steps; n++) out.push([mix(ax, bx, n / steps), mix(az, bz, n / steps)]);
  }
  return out;
}

/** Worn asphalt with a dashed middle line, edge lines, patches and cracks, its sides crumbling away. */
function roadPicture(): THREE.CanvasTexture {
  const [w, h] = [128, 256];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const px = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [u, v] = [x / w, y / h];
      const rough = fbm(u * 24, v * 48, 2, 61, 24);
      const big = fbm(u * 3, v * 6, 3, 63, 3);
      let l = 72 + (rough - 0.5) * 46 + (big - 0.5) * 34;
      // Two lanes worn smooth by wheels.
      for (const lane of [0.2, 0.36, 0.64, 0.8]) l -= 9 * smooth(0.06, 0, Math.abs(u - lane));
      const gone = noise(u * 30, v * 60, 66, 30) < 0.32 ? 0.25 : 1;
      const line = (Math.abs(u - 0.5) < 0.014 && v * 4 - Math.floor(v * 4) < 0.55) || Math.abs(u - 0.115) < 0.01 || Math.abs(u - 0.885) < 0.01;
      const [near, next] = [noise(u * 9 + big * 3, v * 18, 67, 9), 0.5];
      if (Math.abs(near - next) < 0.012) l -= 26;
      if (line) l = mix(l, 214, 0.8 * gone);
      const edge = Math.min(u, 1 - u);
      const o = (y * w + x) * 4;
      px.data.set([l * 0.97, l, l * 1.04, 255 * smooth(0.015, 0.05, edge + (rough - 0.5) * 0.07)], o);
    }
  }
  g.putImageData(px, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
