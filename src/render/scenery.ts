import * as THREE from 'three';
import type { MapDef } from '../sim/catalog';
import { BRIDGE, CITY, CLIFF, FOREST, MOUNTAIN, RAMP, WATER, allRects } from '../sim/terrain';
import { Kit, ModelMesh, stacked, type Levels, kitMaterial } from './kit';
import { LAKE_DEPTH, insideBy, scatter, type Heights } from './landscape';
import { bridgeSides, cityBlock, landmark, type CityLook } from './models/city';
import { NATURE, type Plant } from './models/nature';

/**
 * What stands on a map: city blocks, bridges, trees, rocks and grass. Large things stand only
 * where no unit can go; on open ground there is nothing taller than a soldier's knee.
 * Everything is cut into squares of the map, so that only those in view are drawn.
 */

/** How wide the squares are (tiles). */
const SQUARE = 40;

/** Which plants grow where, by the map's look, with their colours. `chance` is out of 1,000 tiles. */
interface Growth {
  plant: Plant;
  chance: number;
  colours: readonly number[];
  size: readonly [number, number];
}
interface Wild {
  /** On mountains: their feet, and the rest. */
  foot: readonly Growth[];
  slope: readonly Growth[];
  /** The trees of forest tiles: one stands on each. */
  forest: readonly Growth[];
  cliff: readonly Growth[];
  shore: readonly Growth[];
  /** On open low and high ground: small things only. */
  low: readonly Growth[];
  high: readonly Growth[];
  city: CityLook;
}

const GREENS = [0x4c6a34, 0x5c7a3a, 0x3f5c30] as const;
const PINES = [0x35523a, 0x2c4632, 0x40603f] as const;
const DRY = [0x9a8a4a, 0x86803e, 0xb09a58] as const;
const grey = [0x8a8d90, 0x75797d, 0x9b9a94] as const;
const RED = [0xa0603e, 0x8a5236, 0xb57850] as const;
const BASALT = [0x4a4646, 0x5c5656, 0x3c3a3c] as const;
const MOSS = [0x6f7a3e, 0x808a4a, 0x5e6a38] as const;
const FALL = [0xb8642a, 0xcc8a30, 0x9a4428, 0x8a7a34] as const;
const SAND = [0xb0885a, 0x9a744c, 0xc09a6a] as const;

const WILD: Record<string, Wild> = {
  snow: {
    foot: [{ plant: 'snowPine', chance: 480, colours: PINES, size: [0.8, 1.35] }, { plant: 'rocks', chance: 160, colours: grey, size: [0.8, 1.5] }],
    slope: [{ plant: 'rocks', chance: 170, colours: grey, size: [1, 2] }, { plant: 'snowPine', chance: 120, colours: PINES, size: [0.7, 1.1] }],
    forest: [{ plant: 'snowPine', chance: 1000, colours: PINES, size: [0.8, 1.35] }],
    cliff: [{ plant: 'rocks', chance: 200, colours: grey, size: [0.5, 1] }, { plant: 'snowPine', chance: 45, colours: PINES, size: [0.55, 0.8] }],
    shore: [{ plant: 'reeds', chance: 260, colours: DRY, size: [0.7, 1.1] }, { plant: 'rock', chance: 100, colours: grey, size: [0.5, 1.2] }],
    low: [{ plant: 'grass', chance: 150, colours: [0x7f8a66, 0x8f9a7a, 0xa89a6c], size: [0.7, 1.3] }, { plant: 'pebbles', chance: 60, colours: grey, size: [0.7, 1.5] }],
    high: [{ plant: 'grass', chance: 40, colours: [0xa0a07c, 0x8a8a66], size: [0.6, 1] }, { plant: 'pebbles', chance: 40, colours: grey, size: [0.7, 1.5] }],
    city: { roof: 0xe9eef1, tree: 0x8a9a94 },
  },
  desert: {
    foot: [{ plant: 'cactus', chance: 130, colours: [0x5f7a44, 0x6d8648], size: [0.8, 1.4] }, { plant: 'rocks', chance: 260, colours: SAND, size: [0.8, 1.6] }],
    slope: [{ plant: 'rocks', chance: 220, colours: SAND, size: [1, 2.1] }],
    forest: [{ plant: 'palm', chance: 1000, colours: [0x5c7f3a, 0x6b8c3c], size: [0.9, 1.4] }],
    cliff: [{ plant: 'rocks', chance: 230, colours: SAND, size: [0.5, 1] }, { plant: 'cactus', chance: 30, colours: [0x5f7a44], size: [0.6, 0.9] }],
    shore: [{ plant: 'palm', chance: 300, colours: [0x5c7f3a, 0x6b8c3c], size: [0.9, 1.4] }, { plant: 'reeds', chance: 240, colours: [0x7c8a4a], size: [0.7, 1.1] }],
    low: [{ plant: 'grass', chance: 75, colours: DRY, size: [0.7, 1.3] }, { plant: 'pebbles', chance: 95, colours: SAND, size: [0.7, 1.5] }],
    high: [{ plant: 'grass', chance: 50, colours: DRY, size: [0.7, 1.2] }, { plant: 'pebbles', chance: 60, colours: SAND, size: [0.7, 1.5] }],
    city: { roof: 0xc9ac80, tree: 0x6d8648 },
  },
  canyon: {
    foot: [{ plant: 'deadTree', chance: 70, colours: DRY, size: [0.8, 1.3] }, { plant: 'rocks', chance: 280, colours: RED, size: [0.8, 1.7] }, { plant: 'tree', chance: 110, colours: GREENS, size: [0.7, 1.1] }],
    slope: [{ plant: 'rocks', chance: 260, colours: RED, size: [1, 2.2] }],
    forest: [{ plant: 'tree', chance: 1000, colours: GREENS, size: [0.8, 1.2] }],
    cliff: [{ plant: 'rocks', chance: 230, colours: RED, size: [0.5, 1.05] }, { plant: 'bush', chance: 80, colours: GREENS, size: [0.8, 1.4] }],
    shore: [{ plant: 'reeds', chance: 260, colours: [0x7c8a4a, 0x6a7a42], size: [0.7, 1.2] }, { plant: 'rock', chance: 130, colours: RED, size: [0.5, 1.3] }],
    low: [{ plant: 'grass', chance: 95, colours: DRY, size: [0.7, 1.3] }, { plant: 'pebbles', chance: 95, colours: RED, size: [0.7, 1.5] }],
    high: [{ plant: 'grass', chance: 330, colours: [0x74883e, 0x8a9a48, 0x68803a], size: [0.7, 1.3] }, { plant: 'flowers', chance: 16, colours: [0xe8c23a, 0xf0ead8], size: [0.8, 1.2] }, { plant: 'bush', chance: 14, colours: GREENS, size: [0.5, 0.8] }],
    city: { roof: 0x9a8c7c, tree: 0x5c7a3a },
  },
  pine: {
    foot: [{ plant: 'pine', chance: 760, colours: PINES, size: [0.85, 1.5] }],
    slope: [{ plant: 'pine', chance: 820, colours: PINES, size: [0.8, 1.4] }, { plant: 'rocks', chance: 60, colours: grey, size: [1, 1.8] }],
    forest: [{ plant: 'pine', chance: 1000, colours: PINES, size: [0.8, 1.4] }],
    cliff: [{ plant: 'rocks', chance: 170, colours: grey, size: [0.5, 1] }, { plant: 'pine', chance: 230, colours: PINES, size: [0.55, 0.9] }, { plant: 'bush', chance: 80, colours: GREENS, size: [0.8, 1.3] }],
    shore: [{ plant: 'reeds', chance: 330, colours: [0x6f8440, 0x7f9048], size: [0.8, 1.2] }, { plant: 'rock', chance: 110, colours: grey, size: [0.5, 1.3] }],
    low: [{ plant: 'grass', chance: 380, colours: [0x5c7a3a, 0x6f8c44, 0x4f6e34], size: [0.7, 1.4] }, { plant: 'flowers', chance: 26, colours: [0xf0ead8, 0xb08ad0, 0xe8c23a], size: [0.8, 1.2] }, { plant: 'bush', chance: 18, colours: GREENS, size: [0.5, 0.8] }, { plant: 'log', chance: 6, colours: GREENS, size: [0.8, 1.1] }, { plant: 'pebbles', chance: 20, colours: grey, size: [0.7, 1.5] }],
    high: [{ plant: 'grass', chance: 40, colours: [0x8f9a70], size: [0.6, 1] }, { plant: 'pebbles', chance: 40, colours: grey, size: [0.7, 1.5] }],
    city: { roof: 0x7a6e60, tree: 0x4c6a34 },
  },
  city: {
    foot: [{ plant: 'tree', chance: 420, colours: GREENS, size: [0.8, 1.3] }, { plant: 'rocks', chance: 150, colours: grey, size: [0.7, 1.4] }],
    slope: [{ plant: 'rocks', chance: 170, colours: grey, size: [1, 1.9] }, { plant: 'bush', chance: 200, colours: GREENS, size: [0.9, 1.6] }],
    forest: [{ plant: 'tree', chance: 1000, colours: GREENS, size: [0.8, 1.3] }],
    cliff: [{ plant: 'rocks', chance: 190, colours: grey, size: [0.5, 1] }, { plant: 'bush', chance: 130, colours: GREENS, size: [0.8, 1.4] }],
    shore: [{ plant: 'reeds', chance: 180, colours: [0x6f8440], size: [0.7, 1.1] }, { plant: 'rock', chance: 150, colours: grey, size: [0.5, 1.2] }],
    low: [{ plant: 'grass', chance: 340, colours: [0x64803c, 0x7c9446, 0x587536], size: [0.7, 1.3] }, { plant: 'flowers', chance: 30, colours: [0xf0ead8, 0xe86a5a, 0xe8c23a], size: [0.8, 1.2] }, { plant: 'bush', chance: 14, colours: GREENS, size: [0.5, 0.8] }, { plant: 'pebbles', chance: 14, colours: grey, size: [0.7, 1.5] }],
    high: [{ plant: 'grass', chance: 260, colours: [0x8f9a4c, 0xa0a456], size: [0.7, 1.2] }, { plant: 'flowers', chance: 22, colours: [0xf0ead8, 0xe8c23a], size: [0.8, 1.2] }, { plant: 'pebbles', chance: 22, colours: grey, size: [0.7, 1.5] }],
    city: { roof: 0x8d877c, tree: 0x5c7a3a },
  },
  ash: {
    foot: [{ plant: 'rocks', chance: 300, colours: BASALT, size: [0.8, 1.7] }, { plant: 'deadTree', chance: 110, colours: [0x5a4c40, 0x6a5a4a], size: [0.8, 1.3] }],
    slope: [{ plant: 'rocks', chance: 280, colours: BASALT, size: [1, 2.2] }],
    forest: [{ plant: 'deadTree', chance: 1000, colours: [0x5a4c40, 0x6a5a4a], size: [0.8, 1.3] }],
    cliff: [{ plant: 'rocks', chance: 240, colours: BASALT, size: [0.5, 1.05] }, { plant: 'bush', chance: 90, colours: MOSS, size: [0.8, 1.3] }],
    shore: [{ plant: 'rock', chance: 220, colours: BASALT, size: [0.5, 1.3] }, { plant: 'reeds', chance: 160, colours: MOSS, size: [0.7, 1.1] }],
    low: [{ plant: 'pebbles', chance: 130, colours: BASALT, size: [0.7, 1.6] }, { plant: 'grass', chance: 110, colours: MOSS, size: [0.6, 1.1] }],
    high: [{ plant: 'grass', chance: 300, colours: MOSS, size: [0.7, 1.3] }, { plant: 'flowers', chance: 18, colours: [0xe86a5a, 0xe8c23a], size: [0.8, 1.2] }, { plant: 'pebbles', chance: 40, colours: BASALT, size: [0.7, 1.5] }],
    city: { roof: 0x6e6a68, tree: 0x6f7a4a },
  },
  delta: {
    foot: [{ plant: 'tree', chance: 560, colours: GREENS, size: [0.8, 1.35] }, { plant: 'rocks', chance: 90, colours: grey, size: [0.7, 1.4] }],
    slope: [{ plant: 'tree', chance: 380, colours: GREENS, size: [0.7, 1.2] }, { plant: 'rocks', chance: 120, colours: grey, size: [1, 1.8] }, { plant: 'bush', chance: 200, colours: GREENS, size: [0.9, 1.5] }],
    forest: [{ plant: 'tree', chance: 1000, colours: GREENS, size: [0.8, 1.35] }],
    cliff: [{ plant: 'rocks', chance: 160, colours: grey, size: [0.5, 1] }, { plant: 'bush', chance: 190, colours: GREENS, size: [0.8, 1.4] }],
    shore: [{ plant: 'reeds', chance: 460, colours: [0x6f8440, 0x86984a, 0x9a9a50], size: [0.8, 1.3] }, { plant: 'palm', chance: 50, colours: [0x5c7f3a, 0x6b8c3c], size: [0.8, 1.2] }],
    low: [{ plant: 'grass', chance: 400, colours: [0x557f38, 0x6c9444, 0x487034], size: [0.7, 1.4] }, { plant: 'flowers', chance: 34, colours: [0xf0ead8, 0xe8c23a, 0xd07ab0], size: [0.8, 1.2] }, { plant: 'bush', chance: 16, colours: GREENS, size: [0.5, 0.8] }],
    high: [{ plant: 'grass', chance: 300, colours: [0x8f9a4c, 0xa0a456], size: [0.7, 1.2] }, { plant: 'flowers', chance: 22, colours: [0xe8c23a], size: [0.8, 1.2] }],
    city: { roof: 0x9a7f66, tree: 0x4c6a34 },
  },
  autumn: {
    foot: [{ plant: 'tree', chance: 620, colours: FALL, size: [0.8, 1.4] }, { plant: 'rocks', chance: 100, colours: grey, size: [0.7, 1.4] }],
    slope: [{ plant: 'tree', chance: 500, colours: FALL, size: [0.75, 1.3] }, { plant: 'rocks', chance: 130, colours: grey, size: [1, 1.9] }],
    forest: [{ plant: 'tree', chance: 1000, colours: FALL, size: [0.8, 1.4] }],
    cliff: [{ plant: 'rocks', chance: 180, colours: grey, size: [0.5, 1] }, { plant: 'bush', chance: 150, colours: FALL, size: [0.8, 1.4] }],
    shore: [{ plant: 'reeds', chance: 280, colours: DRY, size: [0.7, 1.2] }, { plant: 'rock', chance: 120, colours: grey, size: [0.5, 1.2] }],
    low: [{ plant: 'grass', chance: 320, colours: [0x9a8a3e, 0xb09a4a, 0x86803a], size: [0.7, 1.3] }, { plant: 'bush', chance: 18, colours: FALL, size: [0.5, 0.8] }, { plant: 'log', chance: 3, colours: DRY, size: [0.8, 1.1] }, { plant: 'pebbles', chance: 18, colours: grey, size: [0.7, 1.5] }],
    high: [{ plant: 'grass', chance: 260, colours: [0xb8924a, 0xa88440], size: [0.7, 1.2] }, { plant: 'bush', chance: 20, colours: FALL, size: [0.5, 0.8] }, { plant: 'pebbles', chance: 22, colours: grey, size: [0.7, 1.5] }],
    city: { roof: 0x8d8078, tree: 0xb8702e },
  },
};

/** Plants too small to throw a shadow worth drawing. */
const SMALL: ReadonlySet<Plant> = new Set<Plant>(['grass', 'flowers', 'pebbles', 'reeds', 'bush', 'log']);

/** The level of detail that throws a plant's shadow. */
const PLANT_SHADOW = 2;

let material: THREE.Material | null = null;
/** Each plant in its levels of detail. */
const shapes = new Map<Plant, Levels>();

function shapeOf(plant: Plant): Levels {
  let g = shapes.get(plant);
  if (!g) {
    const make = (level: number): THREE.BufferGeometry => {
      const k = new Kit(level);
      NATURE[plant](k);
      return k.geometry();
    };
    shapes.set(plant, (g = stacked([0, 1, 2].map(make))));
  }
  return g;
}

/** The same shape with room for its own instances: the corners are shared. */
function copyOf({ shape, ranges }: Levels): Levels {
  const c = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(shape.attributes)) c.setAttribute(name, a);
  c.setIndex(shape.index);
  return { shape: c, ranges };
}

/** Puts everything on the map: large things into `group`, small ones into `small`. Returns the plants of each, which have simpler versions, and the sides of each bridge. */
export function buildScenery(map: MapDef, heights: Heights, group: THREE.Group, small: THREE.Group, casters: THREE.Object3D[]): { plants: ModelMesh[]; pebbles: ModelMesh[]; bridges: THREE.Object3D[] } {
  const paint = (material ??= kitMaterial());
  const wild = WILD[map.shapes.look] ?? WILD.snow!;
  const white = new THREE.Color(0xffffff);
  const add = (levels: Levels, count: number, fill: (m: ModelMesh) => void, into: THREE.Group, shadow: boolean): ModelMesh => {
    const m = new ModelMesh(levels, paint, count, PLANT_SHADOW);
    m.begin();
    fill(m);
    m.end();
    m.mesh.computeBoundingSphere();
    m.mesh.frustumCulled = true;
    if (shadow) casters.push(m.mesh);
    into.add(m.mesh);
    return m;
  };
  const square = (x: number, z: number): string => `${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`;

  // Built things: one shape a square.
  const built = new Map<string, Kit>();
  const kitAt = (x: number, z: number): Kit => {
    const key = square(x, z);
    let k = built.get(key);
    // The middle level: they are many, large, and always drawn whole.
    if (!k) built.set(key, (k = new Kit(1)));
    return k;
  };
  allRects(map.shapes, map.shapes.blocks).forEach(([x, y, w, h], i) => {
    const [cx, cz] = [x + w / 2, y + h / 2];
    cityBlock(kitAt(cx, cz), cx, heights.at(cx, cz), cz, w, h, i * 31 + w, wild.city);
  });
  if (map.shapes.landmark) {
    const [x, y, w, h] = map.shapes.landmark;
    landmark(kitAt(x, y), x + w / 2, heights.at(x + w / 2, y + h / 2), y + h / 2, w, h, wild.city);
  }
  const still = new THREE.Matrix4();
  const stand = (k: Kit): THREE.Object3D =>
    add(stacked([k.geometry()]), 1, (m) => {
      const [arr, n] = m.next(white, white);
      still.toArray(arr, n * 16);
    }, group, true).mesh;
  for (const k of built.values()) stand(k);
  // Each by itself, because it may fall.
  const bridges = allRects(map.shapes, map.shapes.bridges).map(([x, y, w, h]) => {
    const k = new Kit(1);
    bridgeSides(k, x, y, w, h, LAKE_DEPTH);
    return stand(k);
  });

  // Wild things.
  const spots = new Map<string, { plant: Plant; at: [x: number, y: number, z: number, size: number, turn: number, colour: number][] }>();
  const { width, height, kind, level } = map.ground;
  const deep = insideBy(map.ground, MOUNTAIN);
  const lake = insideBy(map.ground, WATER);
  const kindAt = (x: number, z: number): number => (x < 0 || z < 0 || x >= width || z >= height ? 0 : kind[z * width + x]!);
  for (let c = 0; c < kind.length; c++) {
    const x = c % width;
    const z = (c - x) / width;
    const here = kind[c]!;
    const growths =
      here === MOUNTAIN ? (deep[c]! <= 2 ? wild.foot : wild.slope) : here === FOREST ? wild.forest : here === CLIFF ? wild.cliff : here === WATER ? (lake[c] === 1 ? wild.shore : null) : here === 0 ? (level[c] ? wild.high : wild.low) : null;
    if (!growths || (here === WATER && [kindAt(x - 1, z), kindAt(x + 1, z), kindAt(x, z - 1), kindAt(x, z + 1)].includes(BRIDGE))) continue;
    if (here === CLIFF && [kindAt(x - 1, z), kindAt(x + 1, z), kindAt(x, z - 1), kindAt(x, z + 1)].includes(RAMP)) continue;
    if (here === 0 && (paved(map, x, z) || kindAt(x, z + 1) === CITY)) continue;
    let dice = (scatter(c * 3 + 1) * 100 + scatter(c * 7 + 5)) / 10;
    for (const { plant, chance, colours, size } of growths) {
      if (dice >= chance) {
        dice -= chance;
        continue;
      }
      const [r1, r2, r3] = [scatter(c * 11 + 2) / 100, scatter(c * 13 + 3) / 100, scatter(c * 17 + 4) / 100];
      const [px, pz] = [x + 0.2 + r1 * 0.6, z + 0.2 + r2 * 0.6];
      const key = `${square(px, pz)} ${plant}`;
      let s = spots.get(key);
      if (!s) spots.set(key, (s = { plant, at: [] }));
      s.at.push([px, heights.shownAt(px, pz) - 0.05, pz, size[0] + (size[1] - size[0]) * r3, r2 * 6.28, colours[Math.floor(r1 * 97) % colours.length]!]);
      break;
    }
  }
  const plants: ModelMesh[] = [];
  const pebbles: ModelMesh[] = [];
  const colour = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const spin = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const place = new THREE.Vector3();
  const grow = new THREE.Vector3();
  for (const { plant, at } of spots.values()) {
    const tiny = SMALL.has(plant);
    const mesh = add(copyOf(shapeOf(plant)), at.length, (m) => {
      for (const [x, y, z, size, turn, hex] of at) {
        const [arr, n] = m.next(colour.set(hex), white);
        m4.compose(place.set(x, y, z), spin.setFromAxisAngle(up, turn), grow.setScalar(size)).toArray(arr, n * 16);
      }
    }, tiny ? small : group, !tiny);
    (tiny ? pebbles : plants).push(mesh);
  }
  return { plants, pebbles, bridges };
}

function paved(map: MapDef, x: number, z: number): boolean {
  return allRects(map.shapes, map.shapes.paved).some(([px, pz, w, h]) => x >= px && z >= pz && x < px + w && z < pz + h);
}
