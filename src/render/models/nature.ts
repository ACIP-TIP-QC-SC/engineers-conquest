import * as THREE from 'three';
import { BLACK, HAZARD, Kit, RUST, STEEL, type Look } from '../kit';

/** Trees, bushes, rocks and grass, and the scrap of a salvage field. Each comes in the colour of its place ('body'); trunks and stalks have their own. */

const BARK: Look = { paint: 0x5b4636, skin: 'bark', scale: 2 };
const leaf: Look = { skin: 'leaf', scale: 1.2 };
const ROCK: Look = { skin: 'concrete', scale: 1.6 };
const SNOW: Look = { paint: 0xeef3f6, skin: 'plain' };

/** One tier of a conifer: a cone whose rim hangs down in ragged points. */
function boughs(k: Kit, r: number, y: number, h: number, points: number, turn: number, look: Look): void {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [];
  const n = points * 2;
  const rim = (i: number): [number, number, number] => {
    const a = (i / n) * Math.PI * 2 + turn;
    const out = i % 2 ? 0.66 : 1 - ((i * 7) % 5) * 0.035;
    return [Math.cos(a) * r * out, i % 2 ? h * 0.2 : -h * 0.04 * ((i * 3) % 4), Math.sin(a) * r * out];
  };
  for (let i = 0; i < n; i++) pos.push(0, h, 0, ...rim(i + 1), ...rim(i), 0, h * 0.3, 0, ...rim(i), ...rim(i + 1));
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  k.add(g, 0, y, 0, look);
}

const pine = (snow: boolean) => (k: Kit): void => {
  k.tube(0.12, 0.06, 1.0, 0, 0.5, 0, BARK, 6);
  const tiers = k.simple ? 3 : 5;
  for (let t = 0; t < tiers; t++) {
    const q = t / (tiers - 1);
    const [y, r] = [0.42 + q * 1.62, 0.84 * (1 - q) ** 0.85 + 0.27];
    const h = (k.simple ? 1.05 : 0.86) - q * 0.12;
    boughs(k, r, y, h, k.simple ? 4 : k.full ? 8 : 6, t * 1.3, { ...leaf, shade: 0.72 + q * 0.42 });
    if (snow) boughs(k, r * 0.8, y + h * 0.24, h * 0.8, k.simple ? 3 : k.full ? 7 : 5, t * 1.3 + 0.3, SNOW);
  }
};

/** A blade or leaf: a flat strip that bends over, `wide` at its foot. */
function blade(k: Kit, x: number, z: number, tall: number, lean: number, way: number, wide: number, look: Look): void {
  if (k.skips(look)) return;
  const g = new THREE.BufferGeometry();
  const [c, s] = [Math.cos(way), Math.sin(way)];
  const at = (out: number, up: number, side: number): number[] => [x + c * out - s * side, up, z + s * out + c * side];
  const [a, b] = [at(0, 0, -wide / 2), at(0, 0, wide / 2)];
  const [d, e] = [at(lean * 0.35, tall * 0.62, -wide * 0.36), at(lean * 0.35, tall * 0.62, wide * 0.36)];
  const tip = at(lean, tall, 0);
  const pos = k.simple ? [...a, ...b, ...tip] : [...a, ...b, ...e, ...a, ...e, ...d, ...d, ...e, ...tip];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...pos, ...pos.flatMap((_, i) => (i % 3 ? [] : pos.slice(pos.length - 3 - i, pos.length - i)))], 3));
  g.computeVertexNormals();
  k.add(g, 0, 0, 0, look);
}

const grass = (k: Kit): void => {
  for (let n = 0; n < 13; n++) {
    const a = n * 2.4;
    const r = 0.028 * n;
    blade(k, Math.cos(a) * r, Math.sin(a) * r, 0.24 + ((n * 5) % 4) * 0.06, 0.08 + ((n * 3) % 5) * 0.035, a + (n % 3) * 0.5, 0.05, { skin: 'plain', flat: true, shade: 0.95 + ((n * 7) % 5) * 0.13, fine: n > 5, tiny: n > 9 });
  }
};

const flowers = (k: Kit): void => {
  for (let n = 0; n < 6; n++) blade(k, Math.cos(n * 2.4) * 0.04 * n, Math.sin(n * 2.4) * 0.04 * n, 0.17, 0.07, n * 2.4, 0.05, { paint: 0x5f7a3a, skin: 'plain', flat: true, shade: 0.9 + (n % 3) * 0.12 });
  for (let n = 0; n < 6; n++) {
    const [x, z, y] = [Math.cos(n * 2.4 + 1) * 0.05 * n, Math.sin(n * 2.4 + 1) * 0.05 * n, 0.22 + (n % 3) * 0.05];
    k.tube(0.045, 0.02, 0.022, x, y, z, { skin: 'plain', flat: true, shade: 1.25, fine: n > 2 }, 5);
    k.tube(0.016, 0.016, 0.03, x, y + 0.004, z, { paint: 0xe8c040, skin: 'plain', tiny: true }, 4);
  }
};

export const NATURE = {
  pine: pine(false),
  snowPine: pine(true),
  tree: (k: Kit): void => {
    k.tube(0.14, 0.08, 1.2, 0, 0.6, 0, BARK, 7);
    k.rod([0, 0.8, 0], [0.38, 1.4, 0.15], 0.05, { ...BARK, fine: true });
    k.rod([0, 0.9, 0], [-0.32, 1.42, -0.2], 0.045, { ...BARK, fine: true });
    k.lump(0.62, 0, 1.72, 0, leaf, 0.86, 1);
    k.lump(0.46, 0.46, 1.42, 0.2, { ...leaf, shade: 0.86 }, 0.85, 2);
    k.lump(0.45, -0.42, 1.46, -0.24, { ...leaf, shade: 0.94 }, 0.85, 3);
    k.lump(0.38, -0.2, 1.42, 0.44, { ...leaf, shade: 1.02, fine: true }, 0.85, 4);
    k.lump(0.36, 0.22, 1.5, -0.46, { ...leaf, shade: 0.9, fine: true }, 0.85, 5);
    k.lump(0.34, 0.12, 2.08, 0.06, { ...leaf, shade: 1.14, fine: true }, 0.8, 6);
  },
  deadTree: (k: Kit): void => {
    k.tube(0.12, 0.05, 1.5, 0, 0.75, 0, BARK, 5);
    for (const [y, a, l] of [[0.8, 0.4, 0.6], [1.05, 2.6, 0.55], [1.3, 4.4, 0.45]] as const) k.rod([0, y, 0], [Math.cos(a) * l, y + l * 0.7, Math.sin(a) * l], 0.035, BARK);
  },
  cactus: (k: Kit): void => {
    const green: Look = { skin: 'ribs', scale: 2 };
    k.tube(0.17, 0.15, 1.5, 0, 0.75, 0, green, 7);
    k.ball(0.15, 0, 1.5, 0, green, 0.8, 7);
    k.rod([0.1, 0.7, 0], [0.45, 0.75, 0], 0.1, green);
    k.tube(0.1, 0.08, 0.6, 0.45, 1.0, 0, green, 6);
    k.rod([-0.1, 0.95, 0], [-0.4, 1.0, 0.05], 0.09, { ...green, fine: true });
    k.tube(0.09, 0.07, 0.45, -0.4, 1.2, 0.05, { ...green, fine: true }, 6);
  },
  palm: (k: Kit): void => {
    k.rod([0, 0, 0], [0.18, 1.0, 0], 0.1, BARK);
    k.rod([0.18, 1.0, 0], [0.24, 1.95, 0.05], 0.08, BARK);
    for (let n = 0; n < 7; n++) {
      const a = n * 0.898;
      k.at(0.24, 1.95, 0.05, () => {
        k.block(0.6, 0.03, 0.26, 0.6, 0.2, 0, 0.32, 0.06, 0, { ...leaf, turn: [0, 0, 0.12] });
        k.block(0.55, 0.03, 0.2, 0.55, 0.06, 0, 0.8, -0.1, 0, { ...leaf, shade: 0.85, turn: [0, 0, -0.62] });
      }, a);
    }
  },
  bush: (k: Kit): void => {
    k.lump(0.28, 0, 0.18, 0, leaf, 0.78, 4);
    k.lump(0.2, 0.25, 0.13, 0.1, { ...leaf, shade: 1.12 }, 0.8, 5);
    k.lump(0.17, -0.18, 0.12, 0.17, { ...leaf, shade: 0.9, fine: true }, 0.8, 6);
    k.lump(0.14, 0.04, 0.32, -0.08, { ...leaf, shade: 1.2, fine: true }, 0.8, 7);
  },
  grass,
  flowers,
  rock: (k: Kit): void => {
    k.lump(0.5, 0, 0.18, 0, ROCK, 0.75, 6);
    k.lump(0.16, 0.46, 0.05, 0.2, { ...ROCK, shade: 0.9, fine: true }, 0.7, 12);
    k.lump(0.12, -0.36, 0.04, 0.36, { ...ROCK, shade: 1.08, fine: true }, 0.7, 13);
  },
  rocks: (k: Kit): void => {
    k.lump(0.5, 0, 0.22, 0, ROCK, 0.95, 7);
    k.lump(0.34, 0.48, 0.1, 0.22, { ...ROCK, shade: 0.88 }, 0.8, 8);
    k.lump(0.22, -0.2, 0.08, 0.5, { ...ROCK, shade: 1.1, fine: true }, 0.8, 9);
    k.lump(0.26, -0.46, 0.1, -0.14, { ...ROCK, shade: 0.95, fine: true }, 0.9, 10);
    k.lump(0.12, 0.3, 0.04, 0.58, { ...ROCK, shade: 1.05, fine: true }, 0.7, 11);
  },
  pebbles: (k: Kit): void => {
    for (const [x, z, r, s] of [[0, 0, 0.11, 1], [0.28, 0.12, 0.07, 2], [-0.12, 0.26, 0.08, 3], [0.1, -0.24, 0.06, 4], [-0.26, -0.1, 0.05, 5], [0.36, -0.12, 0.045, 6]] as const) k.lump(r, x, 0.02, z, { skin: 'concrete', shade: 1.3, fine: s > 4 }, 0.7, s);
  },
  log: (k: Kit): void => {
    k.pipe(0.13, 0.1, 1.2, 0, 0.11, 0, BARK, 6);
    k.rod([0.2, 0.14, 0], [0.36, 0.3, 0.14], 0.03, { ...BARK, fine: true });
  },
  reeds: (k: Kit): void => {
    for (let n = 0; n < 8; n++) {
      const a = n * 2.4;
      k.tube(0.025, 0.012, 0.8 + (n % 3) * 0.14, Math.cos(a) * 0.05 * n, 0.4, Math.sin(a) * 0.05 * n, { skin: 'plain', flat: true, shade: 1.15, turn: [Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12] }, 3, true);
    }
  },
} satisfies Record<string, (k: Kit) => void>;
export type Plant = keyof typeof NATURE;

const scrap: Look = { skin: 'scrap', scale: 1.2 };

/** Heaps on a salvage field: plates and girders, an old engine with gears, a wrecked car, and drums. */
export const HEAPS: readonly ((k: Kit) => void)[] = [
  (k) => {
    k.lump(0.52, 0, 0.12, 0, { ...scrap, paint: 0x8d7a68 }, 0.62, 21);
    k.box(0.8, 0.05, 0.5, 0.1, 0.36, 0.05, { paint: STEEL, skin: 'panel', turn: [0.25, 0.4, 0.3] });
    k.rod([-0.6, 0.05, 0.3], [0.5, 0.6, -0.2], 0.05, { paint: RUST, skin: 'plain' });
    k.rod([-0.3, 0.1, -0.5], [0.35, 0.5, 0.35], 0.04, { paint: 0x9a5a34, skin: 'plain' });
    k.box(0.5, 0.05, 0.4, -0.35, 0.2, -0.25, { paint: 0x4f6a7a, skin: 'ribs', turn: [-0.4, 1, 0.2], fine: true });
  },
  (k) => {
    k.lump(0.46, 0, 0.1, 0, { ...scrap, paint: 0x7d6a5c }, 0.55, 22);
    k.box(0.44, 0.34, 0.34, 0.05, 0.36, 0, { paint: 0x5d6064, skin: 'vent', scale: 2, turn: [0.1, 0.5, 0.2] });
    k.tube(0.3, 0.3, 0.08, -0.36, 0.26, 0.2, { paint: 0xa8854a, skin: 'hub', scale: 'fit', turn: [1.1, 0, 0.3] }, 12);
    k.tube(0.2, 0.2, 0.07, 0.4, 0.14, -0.3, { paint: STEEL, skin: 'hub', scale: 'fit', turn: [0.3, 0, -0.4] }, 10);
    k.tube(0.05, 0.05, 0.7, 0.2, 0.35, 0.36, { paint: RUST, skin: 'plain', turn: [0.7, 0, 0.9], fine: true }, 5);
  },
  (k) => {
    k.block(1.15, 0.26, 0.54, 1.05, 0.5, 0, 0, 0.24, 0, { paint: 0x8a4a34, skin: 'scrap', scale: 0.8, turn: [0.12, 0, 0.08] });
    k.block(0.6, 0.2, 0.48, 0.4, 0.4, -0.04, -0.06, 0.46, 0, { paint: BLACK, skin: 'glass', scale: 'fit', turn: [0.12, 0, 0.08] });
    k.tube(0.17, 0.17, 0.1, 0.55, 0.06, 0.45, { paint: BLACK, skin: 'hub', scale: 'fit' }, 9);
    k.lump(0.24, -0.5, 0.08, -0.36, { ...scrap, paint: 0x8d7a68, fine: true }, 0.7, 23);
  },
  (k) => {
    k.lump(0.36, 0.1, 0.08, 0.1, { ...scrap, paint: 0x86705e }, 0.6, 24);
    k.tube(0.17, 0.17, 0.48, -0.25, 0.24, 0.1, { paint: 0x3f6a5a, skin: 'ribs' }, 9);
    k.pipe(0.17, 0.17, 0.48, 0.2, 0.17, -0.3, { paint: 0xa04a30, skin: 'ribs', turn: [0, 0.5, 0] }, 9);
    k.box(0.9, 0.08, 0.1, 0.1, 0.34, 0.2, { paint: HAZARD, skin: 'hazard', turn: [0, 0.8, 0.25] });
    k.box(0.32, 0.32, 0.32, 0.34, 0.2, 0.32, { paint: 0x77808a, skin: 'panel', scale: 2, turn: [0.2, 0.4, 0], fine: true });
  },
];
