import { BLACK, HAZARD, Kit, RUST, STEEL, type Look } from '../kit';

/** Trees, bushes, rocks and grass, and the scrap of a salvage field. Each comes in the colour of its place ('body'); trunks and stalks have their own. */

const BARK: Look = { paint: 0x5b4636, skin: 'bark', scale: 2 };
const leaf: Look = { skin: 'leaf', scale: 1.2 };
const SNOW: Look = { paint: 0xeef3f6, skin: 'plain' };

const pine = (snow: boolean) => (k: Kit): void => {
  k.tube(0.11, 0.07, 0.8, 0, 0.4, 0, BARK, 5);
  for (const [y, r, h] of [[0.95, 0.78, 1.0], [1.55, 0.6, 0.95], [2.15, 0.4, 0.9]] as const) {
    k.tube(r, 0.03, h, 0, y, 0, { ...leaf, shade: 0.8 + y * 0.12, turn: [0.05, y * 2, 0.04] }, 7, true);
    if (snow) k.tube(r * 0.72, 0.02, h * 0.68, 0.02, y + h * 0.19, 0.02, { ...SNOW, turn: [0.05, y * 2 + 0.3, 0.04] }, 6, true);
  }
};

const grass = (k: Kit): void => {
  for (let n = 0; n < 7; n++) {
    const a = n * 2.4;
    const [x, z] = [Math.cos(a) * 0.05 * n, Math.sin(a) * 0.05 * n];
    k.tube(0.035, 0.002, 0.26 + (n % 3) * 0.08, x, 0.13, z, { skin: 'plain', flat: true, shade: 1.05 + (n % 4) * 0.2, turn: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35], fine: n > 3 }, 3, true);
  }
};

export const NATURE = {
  pine: pine(false),
  snowPine: pine(true),
  tree: (k: Kit): void => {
    k.tube(0.13, 0.08, 1.1, 0, 0.55, 0, BARK, 5);
    k.rod([0, 0.9, 0], [0.35, 1.4, 0.15], 0.05, { ...BARK, fine: true });
    k.lump(0.72, 0, 1.65, 0, leaf, 0.85, 1);
    k.lump(0.46, 0.45, 1.4, 0.2, { ...leaf, shade: 0.88 }, 0.85, 2);
    k.lump(0.42, -0.4, 1.45, -0.22, { ...leaf, shade: 1.08, fine: true }, 0.85, 3);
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
    k.lump(0.3, 0, 0.16, 0, leaf, 0.75, 4);
    k.lump(0.2, 0.25, 0.12, 0.1, { ...leaf, shade: 1.12, fine: true }, 0.8, 5);
  },
  grass,
  rock: (k: Kit): void => {
    k.lump(0.5, 0, 0.18, 0, { skin: 'concrete' }, 0.75, 6);
  },
  rocks: (k: Kit): void => {
    k.lump(0.5, 0, 0.2, 0, { skin: 'concrete' }, 0.85, 7);
    k.lump(0.32, 0.5, 0.1, 0.22, { skin: 'concrete', shade: 0.88 }, 0.8, 8);
    k.lump(0.2, -0.2, 0.08, 0.5, { skin: 'concrete', shade: 1.1, fine: true }, 0.8, 9);
  },
  pebbles: (k: Kit): void => {
    for (const [x, z, r, s] of [[0, 0, 0.11, 1], [0.28, 0.12, 0.07, 2], [-0.12, 0.26, 0.08, 3], [0.1, -0.24, 0.06, 4]] as const) k.lump(r, x, 0.02, z, { skin: 'concrete', shade: 1.35 }, 0.7, s);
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
