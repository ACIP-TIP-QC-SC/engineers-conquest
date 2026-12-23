import * as THREE from 'three';
import type { MapDef } from '../sim/catalog';
import { BRIDGE, CITY, CLIFF, MOUNTAIN, RAMP, ROUGH, WATER, allRects, flipsOf, type Ground } from '../sim/terrain';

/**
 * How a map's ground looks: its height at every spot, one mesh for the whole
 * map, and a painted picture laid over it. Only for the screen: the rules know
 * two levels, not heights.
 */

/** How far a plateau rises above low ground (tiles). */
export const PLATEAU_HEIGHT = 2;
const LAKE_DEPTH = 0.7;
/** Pixels per tile of the painted ground. */
const PX = 4;

/** Height of the ground at every tile corner, for units to stand on, and with mountains and lake beds for drawing. */
export class Heights {
  private readonly walk: Float32Array;
  readonly shown: Float32Array;
  private readonly across: number;

  constructor(readonly ground: Ground) {
    const { width, height, kind, level, rampOf, ramps } = ground;
    this.across = width + 1;
    this.walk = new Float32Array((width + 1) * (height + 1));
    this.shown = new Float32Array(this.walk.length);
    const deep = insideBy(ground, MOUNTAIN);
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
    const { width, height } = this.ground;
    const tx = Math.max(0, Math.min(width - 1, Math.floor(x)));
    const tz = Math.max(0, Math.min(height - 1, Math.floor(z)));
    const fx = Math.max(0, Math.min(1, x - tx));
    const fz = Math.max(0, Math.min(1, z - tz));
    const o = tz * this.across + tx;
    const a = this.walk[o]! + (this.walk[o + 1]! - this.walk[o]!) * fx;
    const b = this.walk[o + this.across]! + (this.walk[o + this.across + 1]! - this.walk[o + this.across]!) * fx;
    return a + (b - a) * fz;
  }

  /** One mesh over the whole map; `uv` 0..1 from the map's top-left corner. With `flat`, without mountains and lake beds. */
  geometry(flat: boolean): THREE.BufferGeometry {
    const { width, height } = this.ground;
    const y = flat ? this.walk : this.shown;
    const pos = new Float32Array(y.length * 3);
    const uv = new Float32Array(y.length * 2);
    for (let i = 0; i < y.length; i++) {
      const cx = i % this.across;
      const cz = (i - cx) / this.across;
      pos.set([cx, y[i]!, cz], i * 3);
      uv.set([cx / width, cz / height], i * 2);
    }
    const index: number[] = [];
    for (let z0 = 0; z0 < height; z0 += FLAT_BLOCK) {
      for (let x0 = 0; x0 < width; x0 += FLAT_BLOCK) {
        const x1 = Math.min(width, x0 + FLAT_BLOCK);
        const z1 = Math.min(height, z0 + FLAT_BLOCK);
        if (this.isFlat(y, x0, z0, x1, z1)) this.fan(index, x0, z0, x1, z1);
        else this.tiles(index, y, x0, z0, x1, z1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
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

/** For each tile of a kind, how many tiles it is in from the edge of its patch (0 for others). */
function insideBy(g: Ground, kind: number): Uint8Array {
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
const WATER_LEVEL = -0.25;

/** Flat ground is drawn in blocks this many tiles wide, to save triangles. */
const FLAT_BLOCK = 8;

/** A number from 0 to 99 for tile c that looks random but is always the same. */
function scatter(c: number): number {
  let n = Math.imul(c ^ (c >>> 7), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  return ((n ^ (n >>> 13)) >>> 0) % 100;
}

type Colours = Record<number, readonly [string, string]>;

/** Colour of each kind of tile, low and high. */
const SNOW: Colours = {
  0: ['#b4bfc4', '#dfe6ea'],
  [ROUGH]: ['#a08f78', '#a08f78'],
  [MOUNTAIN]: ['#767b80', '#767b80'],
  [WATER]: ['#33566b', '#33566b'],
  [CITY]: ['#4b4f54', '#4b4f54'],
  5: ['#93a294', '#93a294'],
  [CLIFF]: ['#6a5f55', '#6a5f55'],
  [RAMP]: ['#c4b08a', '#c4b08a'],
  [BRIDGE]: ['#8d8a84', '#8d8a84'],
};
/** By the `look` in a map's file: what differs from snow. */
const LOOKS: Record<string, Colours> = {
  snow: SNOW,
  desert: {
    ...SNOW,
    0: ['#cdb27e', '#e6d09c'],
    [ROUGH]: ['#a1845a', '#a1845a'],
    [MOUNTAIN]: ['#94775a', '#94775a'],
    [WATER]: ['#5d6b58', '#5d6b58'],
    [CLIFF]: ['#8a5f3e', '#8a5f3e'],
    [RAMP]: ['#b9935c', '#b9935c'],
  },
  canyon: {
    ...SNOW,
    0: ['#c79a6b', '#9daa6c'],
    [ROUGH]: ['#9c7250', '#9c7250'],
    [MOUNTAIN]: ['#8f5b41', '#8f5b41'],
    [WATER]: ['#3b6a70', '#3b6a70'],
    [CLIFF]: ['#a0583a', '#a0583a'],
    [RAMP]: ['#bb8f5f', '#bb8f5f'],
  },
  pine: {
    ...SNOW,
    0: ['#7f9270', '#dfe5e0'],
    [ROUGH]: ['#6b6f58', '#6b6f58'],
    [MOUNTAIN]: ['#5f6d58', '#5f6d58'],
    [WATER]: ['#34586b', '#34586b'],
    [CLIFF]: ['#6d6a63', '#6d6a63'],
    [RAMP]: ['#a8a58c', '#a8a58c'],
  },
  city: {
    ...SNOW,
    0: ['#a3ab98', '#c3c9b2'],
    [CLIFF]: ['#6f6a62', '#6f6a62'],
    [RAMP]: ['#c0ab84', '#c0ab84'],
  },
};

/** Paints the ground from above, `px` pixels to a tile. The 3D ground and the minimap both use it. */
export function paintGround(map: MapDef, px: number, canvas: HTMLCanvasElement): void {
  const { width, height, ground, shapes } = map;
  canvas.width = width * px;
  canvas.height = height * px;
  const g = canvas.getContext('2d')!;
  const colours = LOOKS[shapes.look] ?? SNOW;
  const tile = (c: number): void => {
    const x = c % width;
    g.fillRect(x * px, ((c - x) / width) * px, px, px);
  };
  const paint = (pick: (kind: number) => boolean): void => {
    for (let c = 0; c < ground.kind.length; c++) {
      const kind = ground.kind[c]!;
      if (!pick(kind)) continue;
      g.fillStyle = colours[kind]![ground.level[c]!]!;
      tile(c);
    }
  };
  paint(() => true);
  if (px > 1) {
    // Speckles, so large areas aren't one flat colour.
    for (let c = 0; c < ground.kind.length; c++) {
      const kind = ground.kind[c]!;
      const n = scatter(c);
      const x = (c % width) * px;
      const y = Math.floor(c / width) * px;
      if (kind === 0 && n < 12) {
        g.fillStyle = n % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(80,95,105,0.10)';
        g.beginPath();
        g.arc(x + px / 2, y + px / 2, px * (0.6 + (n % 5) * 0.25), 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // Streets and roads, then once more whatever they must not cover.
  g.fillStyle = '#565b60';
  for (const [x, y, w, h] of allRects(shapes, shapes.paved)) g.fillRect(x * px, y * px, w * px, h * px);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [colour, wide] of [
    ['#8b9297', 5],
    ['#6b7075', 4],
  ] as const) {
    g.strokeStyle = colour;
    g.lineWidth = wide * px;
    for (const road of shapes.roads ?? []) {
      for (const [across, down] of flipsOf(shapes)) {
        g.beginPath();
        for (const [x, y] of road) g.lineTo((across ? width - x : x) * px, (down ? height - y : y) * px);
        g.stroke();
      }
    }
  }
  paint((kind) => kind !== 0 && kind !== CITY && kind !== BRIDGE);
  if (px > 1) {
    // Gravel on rock and rough ground, and darker lines across the ramps.
    for (let c = 0; c < ground.kind.length; c++) {
      const kind = ground.kind[c]!;
      const n = scatter(c);
      const x = (c % width) * px;
      const y = Math.floor(c / width) * px;
      if (kind === ROUGH || kind === CLIFF || kind === MOUNTAIN) {
        g.fillStyle = n % 2 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.13)';
        g.fillRect(x + (n % px), y + ((n >> 3) % px), px >> 1, px >> 1);
      }
    }
    g.fillStyle = 'rgba(90,70,40,0.28)';
    for (const [x, y, w, h, side] of ground.ramps) {
      const down = side === 'N' || side === 'S';
      for (let k = 1; k < (down ? h : w); k += 2) {
        if (down) g.fillRect((x + 1) * px, (y + k) * px, (w - 2) * px, 1);
        else g.fillRect((x + k) * px, (y + 1) * px, 1, (h - 2) * px);
      }
    }
    // Joints across the bridges.
    g.fillStyle = 'rgba(40,40,40,0.35)';
    for (const [x, y, w, h] of allRects(shapes, shapes.bridges)) {
      for (let k = 3; k < Math.max(w, h); k += 3) {
        if (w >= h) g.fillRect((x + k) * px, y * px, 1, h * px);
        else g.fillRect(x * px, (y + k) * px, w * px, 1);
      }
    }
    // A dark line along the top of every cliff: those facing away from the view show nothing else.
    g.fillStyle = 'rgba(62,50,42,0.75)';
    for (let c = 0; c < ground.kind.length; c++) {
      if (!ground.level[c] || ground.kind[c] === CLIFF) continue;
      const x = c % width;
      const y = (c - x) / width;
      if (x > 0 && ground.kind[c - 1] === CLIFF) g.fillRect(x * px, y * px, 1, px);
      if (x < width - 1 && ground.kind[c + 1] === CLIFF) g.fillRect((x + 1) * px - 1, y * px, 1, px);
      if (y > 0 && ground.kind[c - width] === CLIFF) g.fillRect(x * px, y * px, px, 1);
      if (y < height - 1 && ground.kind[c + width] === CLIFF) g.fillRect(x * px, (y + 1) * px - 1, px, 1);
    }
    // The grid every eight tiles, as on flat ground.
    g.fillStyle = 'rgba(70,80,88,0.13)';
    for (let x = 0; x <= width; x += 8) g.fillRect(x * px, 0, 1, height * px);
    for (let y = 0; y <= height; y += 8) g.fillRect(0, y * px, width * px, 1);
  }
  g.fillStyle = px > 1 ? '#7d7466' : '#8a7350';
  for (const f of map.fields) {
    g.beginPath();
    g.arc((f.x + 0.5) * px, (f.y + 0.5) * px, (f.radius + 0.5) * px, 0, Math.PI * 2);
    g.fill();
  }
}

/** The map's ground as 3D objects: the painted ground, water, city blocks and the pines on mountain slopes. `casters` get those that throw shadows. */
export function buildLandscape(map: MapDef, heights: Heights, casters: THREE.Object3D[]): THREE.Group {
  const group = new THREE.Group();
  const canvas = document.createElement('canvas');
  paintGround(map, PX, canvas);
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.flipY = false;
  picture.anisotropy = 4;
  const ground = new THREE.Mesh(heights.geometry(false), new THREE.MeshLambertMaterial({ map: picture, flatShading: true }));
  ground.receiveShadow = true;
  group.add(ground);
  if (map.ground.kind.includes(WATER)) {
    const water = new THREE.Mesh(
      waterSheet(map),
      new THREE.MeshLambertMaterial({ color: 0x3f7fa3 }),
    );
    group.add(water);
  }
  const city = buildCity(map, heights);
  if (city) {
    casters.push(city);
    group.add(city);
  }
  const rails = buildRails(map);
  if (rails) {
    casters.push(rails);
    group.add(rails);
  }
  const pines = map.shapes.look === 'desert' || map.shapes.look === 'canyon' ? null : buildPines(map, heights);
  if (pines) {
    casters.push(pines);
    group.add(pines);
  }
  return group;
}

/** The water's surface: a strip for each row of lake tiles, only where there are lakes. */
function waterSheet(map: MapDef): THREE.BufferGeometry {
  const { width, height, kind } = map.ground;
  const pos: number[] = [];
  const index: number[] = [];
  for (let z = 0; z < height; z++) {
    for (let x = 0; x < width; x++) {
      if (kind[z * width + x] !== WATER) continue;
      const from = x;
      while (x < width && kind[z * width + x] === WATER) x++;
      const k = pos.length / 3;
      pos.push(from, WATER_LEVEL, z, x, WATER_LEVEL, z, from, WATER_LEVEL, z + 1, x, WATER_LEVEL, z + 1);
      index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The two sides of every bridge: a kerb along the edge with posts, down into the water. */
function buildRails(map: MapDef): THREE.InstancedMesh | null {
  const bridges = allRects(map.shapes, map.shapes.bridges);
  if (bridges.length === 0) return null;
  const boxes: [number, number, number, number, number, number][] = [];
  for (const [x, y, w, h] of bridges) {
    const along = w >= h;
    const long = along ? w : h;
    for (const side of [0.15, (along ? h : w) - 0.15]) {
      const box = (at: number, length: number, thick: number, from: number, tall: number): void => {
        boxes.push(along ? [x + at, y + side, length, thick, from, tall] : [x + side, y + at, thick, length, from, tall]);
      };
      box(long / 2, long, 0.3, -LAKE_DEPTH, LAKE_DEPTH + 0.35);
      for (let k = 0; k <= long; k += 3) box(k, 0.5, 0.5, -LAKE_DEPTH, LAKE_DEPTH + 0.8);
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x77716a }), boxes.length);
  const m = new THREE.Matrix4();
  boxes.forEach(([x, z, w, d, from, tall], k) => mesh.setMatrixAt(k, m.makeScale(w, tall, d).setPosition(x, from, z)));
  return mesh;
}

/** City blocks: four buildings of different heights on each, and a stepped tower on the landmark. */
function buildCity(map: MapDef, heights: Heights): THREE.InstancedMesh | null {
  const blocks = allRects(map.shapes, map.shapes.blocks);
  const mark = map.shapes.landmark;
  if (blocks.length === 0 && !mark) return null;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial(), blocks.length * 4 + 3);
  const shades = [0x8a8f96, 0x9da3a8, 0x7b8086, 0xa9a39a, 0x8f8a84];
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  let k = 0;
  const box = (x: number, z: number, w: number, d: number, tall: number, shade: number): void => {
    mesh.setMatrixAt(k, m.makeScale(w, tall, d).setPosition(x, heights.at(x, z), z));
    mesh.setColorAt(k++, col.set(shade));
  };
  blocks.forEach(([x, y, w, h], i) => {
    for (let q = 0; q < 4; q++) {
      box(x + (q & 1) * (w / 2) + w / 4, y + (q >> 1) * (h / 2) + h / 4, w / 2 - 0.25, h / 2 - 0.25, 2.5 + ((i * 7 + q * 3) % 6) * 1.1, shades[(i + q) % shades.length]!);
    }
  });
  if (mark) {
    const [x, y, w, h] = mark;
    for (const [part, tall, shade] of [
      [0.96, 2.2, 0x8f8a84],
      [0.62, 6, 0xa9a39a],
      [0.3, 11, 0x9da3a8],
    ] as const) {
      box(x + w / 2, y + h / 2, w * part, h * part, tall, shade);
    }
  }
  mesh.count = k;
  mesh.receiveShadow = true;
  return mesh;
}

/** Pines here and there on the lower slopes of mountains, where no unit goes. */
function buildPines(map: MapDef, heights: Heights): THREE.InstancedMesh | null {
  const spots: [number, number, number][] = [];
  const deep = insideBy(map.ground, MOUNTAIN);
  for (let c = 0; c < deep.length; c++) {
    // In the forest look, trees cover a mountain; elsewhere they stand round its foot.
    const forest = map.shapes.look === 'pine';
    if (!deep[c] || (!forest && deep[c]! > 2)) continue;
    const n = scatter(c);
    if (n < (forest ? 130 : 45)) spots.push([(c % map.width) + 0.5, Math.floor(c / map.width) + 0.5, n]);
  }
  if (spots.length === 0) return null;
  const mesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.62, 2.2, 6).translate(0, 1.2, 0), new THREE.MeshLambertMaterial(), spots.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  spots.forEach(([x, z, n], i) => {
    const s = 0.8 + (n % 5) * 0.1;
    const o = Math.floor(z) * (map.width + 1) + Math.floor(x);
    const y = Math.min(heights.shown[o]!, heights.shown[o + 1]!, heights.shown[o + map.width + 1]!, heights.shown[o + map.width + 2]!);
    mesh.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x, y, z));
    mesh.setColorAt(i, col.set(n % 3 === 0 ? 0x3e5a44 : 0x2f4a36));
  });
  return mesh;
}
