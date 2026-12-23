import { BLACK, BRASS, CONCRETE, COPPER, DARK, GLASS, HAZARD, Kit, LIGHT, RUST, SKINTONE, STEEL, type Look } from '../kit';

/**
 * The look of every unit, by its id in the catalog. `base` turns with the hull and `top`
 * with the gun; soldiers and aircraft are a base alone. All shapes are this game's own.
 */

export interface UnitModel {
  base: (k: Kit) => void;
  top?: (k: Kit) => void;
}

const PI = Math.PI;
const recoil = { rig: Kit.recoil };
const lamp: Look = { paint: LIGHT, skin: 'lamp', glow: true, fine: true };

/** A cannon along +x from `x`, `long` tiles, with a sleeve and a muzzle brake. */
function barrel(k: Kit, x: number, y: number, z: number, long: number, r: number, look: Look = { paint: DARK }): void {
  k.pipe(r, r * 0.85, long, x + long / 2, y, z, { skin: 'plain', ...look, ...recoil });
  k.pipe(r * 1.45, r * 1.45, long * 0.28, x + long * 0.2, y, z, { skin: 'plain', ...look, ...recoil, fine: true });
  k.box(r * 3.4, r * 2.7, r * 3.4, x + long - r * 1.2, y, z, { skin: 'vent', ...look, ...recoil });
}

/** Road wheels on both sides at the given spots along x. */
function wheels(k: Kit, at: readonly number[], r: number, wide: number, z: number): void {
  k.both((s) => at.forEach((x) => k.wheel(r, wide, x, z * s)));
}

function headlights(k: Kit, x: number, y: number, z: number): void {
  k.both((s) => k.box(0.05, 0.09, 0.14, x, y, z * s, lamp));
}

function hatch(k: Kit, x: number, y: number, z: number, r = 0.15): void {
  k.tube(r, r, 0.07, x, y, z, { fine: true });
  k.tube(r * 0.75, r * 0.65, 0.05, x, y + 0.05, z, { paint: DARK, fine: true });
}

function exhaust(k: Kit, x: number, y: number, z: number, tall = 0.4): void {
  k.tube(0.05, 0.05, tall, x, y + tall / 2, z, { paint: DARK, skin: 'plain' });
  k.tube(0.065, 0.065, tall * 0.5, x, y + tall * 0.4, z, { paint: STEEL, skin: 'vent', scale: 4, fine: true });
}

/** An aerial with a small tip. */
function aerial(k: Kit, x: number, y: number, z: number, tall = 0.7): void {
  k.rod([x, y, z], [x - 0.12, y + tall, z], 0.013, { paint: BLACK, fine: true });
}

/** The cab of a truck, its windscreen forward. */
function cab(k: Kit, x: number, y: number, long: number, tall: number, wide: number, look: Look = {}): void {
  k.box(long, tall * 0.5, wide, x, y + tall * 0.25, 0, look);
  k.block(long * 0.95, tall * 0.5, wide * 0.96, long * 0.62, wide * 0.86, -long * 0.1, x, y + tall * 0.75, 0, look);
  // Windscreen and side windows stand a little out of the body.
  k.block(0.04, tall * 0.36, wide * 0.8, 0.04, wide * 0.72, -long * 0.18, x + long * 0.41, y + tall * 0.72, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
  k.both((s) => k.box(long * 0.45, tall * 0.28, 0.03, x - long * 0.06, y + tall * 0.72, s * wide * 0.462, { paint: GLASS, skin: 'glass', scale: 'fit' }));
  k.box(0.05, tall * 0.2, wide * 0.6, x + long * 0.5, y + tall * 0.2, 0, { paint: DARK, skin: 'vent', scale: 3 });
  headlights(k, x + long * 0.5, y + tall * 0.24, wide * 0.38);
}

interface Man {
  /** What he wears besides his uniform: 'helmet', 'mask', 'hood', 'cap'. */
  head?: 'helmet' | 'mask' | 'hood';
  gun?: (k: Kit) => void;
  pack?: (k: Kit) => void;
  bulk?: number;
  uniform?: Look;
  /** Bare arms, or fists. */
  bare?: boolean;
}

/** A soldier with legs that walk, facing where he aims. */
function man(k: Kit, { head = 'helmet', gun, pack, bulk = 1, uniform = {}, bare }: Man): void {
  const cloth: Look = { skin: 'cloth', scale: 2, ...uniform };
  const w = 0.13 * bulk;
  k.both((s) => {
    const rig = Kit.leg(0, 0.42, s > 0 ? 0 : 1, 0.7);
    k.box(0.14, 0.36, 0.13, 0, 0.24, s * 0.085, { ...cloth, shade: 0.7, rig });
    k.box(0.2, 0.09, 0.13, 0.03, 0.045, s * 0.085, { paint: BLACK, rig });
  });
  k.block(0.2 * bulk, 0.34, 0.27 * bulk, 0.24 * bulk, 0.36 * bulk, 0, 0, 0.58, 0, cloth);
  // The vest in the owner's colour, and a belt.
  k.box(0.25 * bulk, 0.2, 0.28 * bulk, 0, 0.62, 0, { paint: 'trim', skin: 'cloth', scale: 2 });
  k.box(0.23 * bulk, 0.05, 0.3 * bulk, 0, 0.44, 0, { paint: DARK, fine: true });
  // Arms forward, on the weapon.
  k.both((s) => k.rod([0, 0.7, s * 0.19 * bulk], [0.2, 0.55, s * 0.1], w * 0.42, bare ? { paint: SKINTONE, skin: 'plain' } : cloth));
  k.ball(0.095, 0.01, 0.85, 0, { paint: SKINTONE, skin: 'plain' }, 1.15, 8);
  if (head === 'helmet') {
    k.dome(0.135, 0, 0.87, 0, { paint: 'trim', skin: 'plain' }, 0.95, 10);
    k.tube(0.155, 0.15, 0.025, 0.02, 0.875, 0, { paint: 'trim', skin: 'plain', fine: true }, 10);
  } else {
    k.dome(0.13, 0, 0.86, 0, { paint: head === 'hood' ? 'body' : 'trim', skin: 'plain' }, 1.05, 10);
    k.box(0.1, 0.11, 0.13, 0.07, 0.83, 0, { paint: BLACK, skin: 'plain' });
    k.both((s) => k.box(0.03, 0.045, 0.045, 0.125, 0.865, s * 0.035, { paint: 0x9fe8c0, skin: 'lamp', glow: true }));
    k.pipe(0.035, 0.045, 0.08, 0.14, 0.79, 0, { paint: STEEL, skin: 'plain', fine: true }, 6);
  }
  pack?.(k);
  gun?.(k);
}

const rifle = (long: number, paint = BLACK) => (k: Kit): void => {
  k.box(long, 0.05, 0.04, 0.16 + long / 2, 0.56, 0.04, { paint, skin: 'plain' });
  k.box(0.14, 0.09, 0.05, 0.12, 0.55, 0.04, { paint, skin: 'plain' });
  k.box(0.04, 0.1, 0.035, 0.27, 0.49, 0.04, { paint, skin: 'plain', fine: true });
};
const backpack = (paint: Look['paint'] = DARK) => (k: Kit): void => {
  k.box(0.12, 0.26, 0.24, -0.17, 0.64, 0, { paint, skin: 'cloth', scale: 2 });
};
const tanks = (paint: Look['paint']) => (k: Kit): void => {
  k.both((s) => k.tube(0.065, 0.065, 0.32, -0.18, 0.64, s * 0.07, { paint, skin: 'plain' }, 8));
};

/** A tank's hull on tracks: sloped nose, engine deck with vents, side skirts. */
function tankHull(k: Kit, long: number, wide: number, body: Look = {}): void {
  k.tracks(long, 0.46, 0.32, wide / 2 - 0.12);
  k.block(long * 0.9, 0.3, wide - 0.5, long * 0.72, wide - 0.5, -0.05, 0, 0.42, 0, body);
  k.block(long * 0.84, 0.13, wide + 0.02, long * 0.78, wide - 0.08, -0.02, 0, 0.56, 0, body);
  k.block(0.34, 0.16, wide - 0.44, 0.02, wide - 0.5, -0.16, long * 0.4, 0.55, 0, { ...body, shade: 1.1 });
  k.box(long * 0.24, 0.05, wide * 0.55, -long * 0.31, 0.645, 0, { paint: DARK, skin: 'vent', scale: 3 });
  k.both((s) => {
    k.box(long * 0.6, 0.18, 0.05, -0.04, 0.45, s * (wide / 2 + 0.05), { paint: 'trim', skin: 'panel' });
    k.box(0.28, 0.12, 0.13, -0.1, 0.68, s * (wide / 2 - 0.1), { paint: DARK, skin: 'panel', fine: true });
    k.box(0.04, 0.1, 0.06, -long * 0.46, 0.46, s * (wide / 2 - 0.36), { paint: 0xff4a2a, skin: 'lamp', glow: true, fine: true });
  });
  headlights(k, long * 0.42, 0.5, wide * 0.34);
}

/** A two-legged mech's legs up to the hip at `hip`, with big feet. */
function mechLegs(k: Kit, hip: number, z: number, s0: number, look: Look = { paint: DARK }): void {
  k.both((s) => {
    const rig = Kit.leg(0, hip, s > 0 ? 0 : 1, 0.45);
    const knee = hip * 0.52;
    k.pipe(0.1 * s0, 0.1 * s0, 0.12 * s0, 0, hip, s * z, { paint: STEEL, skin: 'hub', scale: 'fit', turn: [0, PI / 2, 0], rig });
    k.rod([0, hip, s * z], [0.16 * s0, knee, s * z], 0.075 * s0, { ...look, rig });
    k.rod([0.16 * s0, knee, s * z], [-0.04 * s0, 0.1 * s0, s * z], 0.06 * s0, { paint: STEEL, skin: 'plain', rig });
    k.block(0.2 * s0, (hip - knee) * 0.75, 0.19 * s0, 0.13 * s0, 0.15 * s0, -0.05, 0.12 * s0, (hip + knee) / 2 - 0.02, s * z, { ...look, paint: 'body', rig });
    k.ball(0.09 * s0, 0.16 * s0, knee, s * z, { paint: BRASS, skin: 'plain', rig }, 1, 7);
    k.block(0.42 * s0, 0.1 * s0, 0.26 * s0, 0.26 * s0, 0.18 * s0, -0.04, 0.02, 0.05 * s0, s * z, { ...look, rig });
    k.both((t) => k.box(0.14 * s0, 0.06 * s0, 0.08 * s0, 0.26 * s0, 0.03 * s0, s * z + t * 0.08 * s0, { paint: STEEL, rig, fine: true }));
  });
}

/** Rotor blades, `n` of them, turning. */
function rotor(k: Kit, x: number, y: number, z: number, r: number, turns = 3.4, n = 4): void {
  const rig = Kit.rotor(x, z, turns);
  k.tube(0.06, 0.05, 0.1, x, y, z, { paint: DARK, rig });
  for (let b = 0; b < n / 2; b++) k.box(r * 2, 0.02, 0.09, x, y + 0.05, z, { paint: BLACK, skin: 'plain', turn: [0, (b * PI * 2) / n, 0], rig });
  k.ring(r, 0.012, x, y + 0.05, z, { paint: DARK, skin: 'plain', fine: true }, 20);
}

/** A copper coil round a line along x. */
function coil(k: Kit, x: number, y: number, z: number, long: number, r: number, n: number, look: Look = {}): void {
  k.pipe(r * 0.55, r * 0.55, long, x, y, z, { paint: DARK, skin: 'plain', ...look });
  for (let i = 0; i < n; i++) k.pipe(r, r, (long / n) * 0.55, x - long / 2 + ((i + 0.5) * long) / n, y, z, { paint: COPPER, skin: 'plain', ...look }, 9);
}
const SPARK = 0x7fdcff;
const ACID = 0xb6f23a;

/** A tank for liquid lying along x, with bands. */
function vessel(k: Kit, x: number, y: number, z: number, long: number, r: number, look: Look = {}): void {
  k.pipe(r, r, long, x, y, z, look, 14);
  k.ball(r, x - long / 2, y, z, { ...look, skin: 'plain' }, 1, 12);
  k.ball(r, x + long / 2, y, z, { ...look, skin: 'plain' }, 1, 12);
  for (const at of [-0.3, 0.3]) k.pipe(r * 1.04, r * 1.04, 0.07, x + at * long, y, z, { paint: 'trim', skin: 'plain' }, 14);
}

export const UNIT_MODELS: Record<string, UnitModel> = {
  testTank: {
    base: (k) => tankHull(k, 1.7, 1.2),
    top: (k) => {
      k.block(0.85, 0.3, 0.76, 0.6, 0.6, -0.05, -0.05, 0.8, 0);
      barrel(k, 0.3, 0.82, 0, 0.95, 0.055);
      hatch(k, -0.2, 0.97, 0.12);
    },
  },

  // ---- Civil Engineering: building machines pressed into service ----
  hardhat: { base: (k) => man(k, { gun: rifle(0.42), pack: backpack(HAZARD) }) },
  demolitionCrew: {
    base: (k) =>
      man(k, {
        uniform: { shade: 0.75 },
        pack: (m) => {
          m.box(0.2, 0.3, 0.32, -0.2, 0.66, 0, { paint: 0xa33a2a, skin: 'wood', scale: 2 });
          for (const z of [-0.09, 0, 0.09]) m.tube(0.04, 0.04, 0.2, -0.2, 0.86, z, { paint: 0xd0482f, skin: 'plain' }, 6);
        },
        gun: (m) => m.box(0.18, 0.14, 0.14, 0.27, 0.54, 0, { paint: HAZARD, skin: 'hazard', scale: 2 }),
      }),
  },
  dumpHauler: {
    base: (k) => {
      wheels(k, [-0.72, -0.3, 0.66], 0.28, 0.24, 0.55);
      k.box(1.95, 0.16, 0.7, -0.02, 0.42, 0, { paint: DARK });
      k.both((s) => k.box(0.6, 0.08, 0.3, 0.66, 0.6, s * 0.55));
      cab(k, 0.74, 0.46, 0.55, 0.62, 1.05);
      // The tipping body, open at the top, with ribs and a load of scrap.
      k.block(1.25, 0.56, 1.1, 1.42, 1.3, 0.02, -0.33, 0.84, 0, { skin: 'ribs', scale: 1.2 });
      k.box(1.28, 0.08, 1.16, -0.32, 1.09, 0, { paint: RUST, skin: 'scrap', scale: 1.3 });
      k.box(0.42, 0.07, 1.2, 0.5, 1.17, 0, { skin: 'ribs' });
      k.both((s) => k.box(1.4, 0.07, 0.06, -0.32, 1.12, s * 0.66, { paint: 'trim', skin: 'plain' }));
      k.box(0.05, 0.3, 1.0, -0.98, 0.72, 0, { paint: HAZARD, skin: 'hazard' });
      exhaust(k, 0.42, 0.8, 0.5, 0.5);
      k.ball(0.07, 0.72, 1.13, 0, { paint: 0xffa020, skin: 'lamp', glow: true, fine: true });
    },
  },
  compactor: {
    // A road roller: a great steel drum in front, wheels behind, a cannon on top.
    base: (k) => {
      const rig = [1, 0.62, 0.36, 0.36] as const;
      k.pipe(0.36, 0.36, 1.12, 0.62, 0.36, 0, { paint: STEEL, skin: 'track', scale: 1, turn: [0, PI / 2, 0], rig }, 18);
      k.both((s) => {
        k.box(0.92, 0.13, 0.1, 0.4, 0.42, s * 0.64);
        k.tube(0.1, 0.1, 0.06, 0.62, 0.36, s * 0.7, { paint: DARK, turn: [PI / 2, 0, 0] });
        k.wheel(0.34, 0.3, -0.6, s * 0.5);
      });
      k.box(0.12, 0.2, 1.36, 1.02, 0.46, 0, { paint: HAZARD, skin: 'hazard' });
      k.block(1.15, 0.36, 0.95, 0.95, 0.84, -0.05, -0.4, 0.6, 0);
      k.block(0.55, 0.12, 1.16, 0.45, 1.1, 0, -0.62, 0.76, 0, { shade: 0.9 });
      k.box(0.3, 0.05, 0.66, -0.78, 0.83, 0, { paint: DARK, skin: 'vent', scale: 3 });
      k.box(0.05, 0.2, 0.7, -0.98, 0.56, 0, { paint: DARK, skin: 'vent', scale: 3 });
      exhaust(k, -0.72, 0.8, 0.34, 0.38);
      headlights(k, 0.18, 0.66, 0.36);
    },
    top: (k) => {
      k.block(0.78, 0.34, 0.74, 0.58, 0.56, -0.04, -0.12, 0.96, 0);
      k.block(0.2, 0.26, 0.4, 0.12, 0.3, 0, 0.3, 0.95, 0, { paint: 'trim' });
      barrel(k, 0.34, 0.95, 0, 0.92, 0.07);
      hatch(k, -0.22, 1.15, 0.13);
      k.box(0.1, 0.09, 0.16, 0.02, 1.17, -0.16, { paint: GLASS, skin: 'glass', scale: 'fit', fine: true });
      aerial(k, -0.4, 1.1, -0.2);
    },
  },
  rockfallLauncher: {
    base: (k) => {
      wheels(k, [-0.7, -0.22, 0.68], 0.26, 0.22, 0.53);
      k.box(1.95, 0.16, 0.74, -0.02, 0.42, 0, { paint: DARK });
      cab(k, 0.72, 0.46, 0.55, 0.6, 1.02);
      k.box(1.3, 0.1, 1.08, -0.36, 0.56, 0, { skin: 'grate' });
      k.both((s) => {
        k.box(0.12, 0.34, 0.12, -0.92, 0.36, s * 0.6, { paint: HAZARD, skin: 'hazard', scale: 2 });
        k.box(0.3, 0.05, 0.26, -0.92, 0.2, s * 0.62, { paint: STEEL });
      });
      // Boulders ready to go.
      for (const [x, z, r] of [[-0.78, 0.32, 0.16], [-0.8, -0.3, 0.15], [-0.52, 0.38, 0.13]] as const) k.ball(r, x, 0.7, z, { paint: CONCRETE, skin: 'concrete' }, 0.9, 6);
    },
    top: (k) => {
      k.tube(0.32, 0.28, 0.14, -0.2, 0.68, 0, { paint: 'trim' }, 12);
      k.both((s) => k.block(0.36, 0.5, 0.09, 0.16, 0.09, 0, -0.2, 0.95, s * 0.24));
      // The throwing arm, up and forward, with a boulder in its cradle.
      k.rod([-0.62, 0.86, 0], [0.72, 1.62, 0], 0.075, { skin: 'panel', ...recoil });
      k.box(0.34, 0.3, 0.4, -0.62, 0.86, 0, { paint: DARK, skin: 'concrete', turn: [0, 0, 0.5], ...recoil });
      k.tube(0.13, 0.22, 0.16, 0.78, 1.68, 0, { paint: STEEL, skin: 'plain', turn: [0, 0, -0.4], ...recoil }, 8);
      k.ball(0.17, 0.79, 1.76, 0, { paint: CONCRETE, skin: 'concrete', ...recoil }, 1, 6);
      k.rod([-0.2, 0.72, 0.13], [0.2, 1.3, 0.05], 0.035, { paint: STEEL, skin: 'plain', fine: true });
    },
  },
  concretePumper: {
    base: (k) => {
      wheels(k, [-0.72, -0.26, 0.68], 0.26, 0.22, 0.53);
      k.box(1.95, 0.16, 0.74, -0.02, 0.42, 0, { paint: DARK });
      cab(k, 0.74, 0.46, 0.5, 0.6, 1.02);
      // The mixing drum, turning.
      const rig = Kit.drill(0.92, 0.25);
      k.pipe(0.24, 0.46, 0.5, -0.72, 0.92, 0, { skin: 'plain', rig }, 14);
      k.pipe(0.46, 0.3, 0.72, -0.1, 0.92, 0, { skin: 'plain', rig }, 14);
      k.pipe(0.475, 0.475, 0.1, -0.44, 0.92, 0, { paint: 'trim', skin: 'hazard', rig }, 14);
      k.both((s) => k.box(0.9, 0.12, 0.14, -0.4, 0.55, s * 0.4, { paint: STEEL, fine: true }));
      k.block(0.24, 0.26, 0.5, 0.3, 0.7, -0.06, -0.98, 0.98, 0, { paint: STEEL });
    },
    top: (k) => {
      // The boom that sprays.
      k.tube(0.16, 0.14, 0.2, 0.34, 1.06, 0, { paint: 'trim' });
      k.rod([0.34, 1.12, 0], [-0.3, 1.62, 0], 0.055, { skin: 'plain' });
      k.rod([-0.3, 1.62, 0], [0.95, 1.38, 0], 0.045, { skin: 'plain' });
      k.rod([0.95, 1.38, 0], [1.12, 1.1, 0], 0.05, { paint: BLACK, skin: 'plain' });
      k.ball(0.08, -0.3, 1.62, 0, { paint: STEEL, skin: 'plain' }, 1, 7);
    },
  },
  skyCrane: {
    base: (k) => {
      k.block(2.0, 0.2, 0.34, 1.9, 0.26, 0, -0.15, 0.22, 0);
      k.block(0.62, 0.55, 0.66, 0.42, 0.5, -0.08, 0.98, 0.04, 0);
      k.block(0.05, 0.34, 0.54, 0.05, 0.42, -0.13, 1.28, 0.06, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
      k.both((s) => {
        k.box(0.34, 0.26, 0.03, 1.0, 0.08, s * 0.31, { paint: GLASS, skin: 'glass', scale: 'fit' });
        k.pipe(0.13, 0.11, 0.55, 0.45, 0.42, s * 0.2, { paint: STEEL, skin: 'vent', scale: 3 });
        k.rod([0.5, 0.15, s * 0.14], [0.45, -0.5, s * 0.48], 0.04, { paint: DARK });
        k.rod([-0.85, 0.15, s * 0.12], [-0.85, -0.5, s * 0.48], 0.04, { paint: DARK });
        k.box(0.3, 0.07, 0.1, 0.45, -0.52, s * 0.48, { paint: BLACK });
        k.box(0.3, 0.07, 0.1, -0.85, -0.52, s * 0.48, { paint: BLACK });
      });
      k.block(0.34, 0.5, 0.07, 0.2, 0.05, -0.12, -1.15, 0.5, 0, { paint: 'trim' });
      k.tube(0.05, 0.05, 0.3, 0.72, 0.52, 0, { paint: STEEL, skin: 'plain' });
      k.tube(0.05, 0.05, 0.4, -1.05, 0.52, 0, { paint: STEEL, skin: 'plain' });
      k.box(0.3, 0.12, 0.3, -0.2, 0.06, 0, { paint: HAZARD, skin: 'hazard', scale: 2 });
      rotor(k, 0.72, 0.66, 0, 1.0, 3.4);
      rotor(k, -1.05, 0.74, 0, 1.0, -3.4);
    },
  },
  tunnelBoringMachine: {
    base: (k) => {
      k.tracks(2.2, 0.5, 0.36, 0.56, -0.2, 6);
      k.pipe(0.7, 0.7, 1.0, 0.1, 0.86, 0, { skin: 'panel' }, 18);
      k.pipe(0.7, 0.56, 0.7, -0.75, 0.86, 0, { skin: 'ribs', turn: [0, PI, 0] }, 18);
      for (const x of [0.52, -0.38]) k.pipe(0.735, 0.735, 0.12, x, 0.86, 0, { paint: 'trim', skin: 'panel' }, 18);
      k.pipe(0.72, 0.72, 0.14, 0.7, 0.86, 0, { paint: HAZARD, skin: 'hazard' }, 18);
      k.box(0.7, 0.18, 0.42, -0.15, 1.6, 0, { paint: DARK, skin: 'vent', scale: 2 });
      k.both((s) => k.box(0.5, 0.3, 0.05, -0.05, 0.95, s * 0.7, { paint: DARK, skin: 'grate', fine: true }));
      // The cutter head, turning, with its picks.
      const rig = Kit.drill(0.86, 0.5);
      k.pipe(0.74, 0.66, 0.2, 0.86, 0.86, 0, { paint: STEEL, skin: 'panel', rig }, 18);
      k.pipe(0.4, 0.06, 0.5, 1.2, 0.86, 0, { paint: STEEL, skin: 'track', rig }, 9);
      for (let i = 0; i < 6; i++) {
        const a = (i * PI) / 3;
        k.box(0.12, 0.62, 0.13, 0.99, 0.86 + Math.cos(a) * 0.36, Math.sin(a) * 0.36, { paint: DARK, turn: [a, 0, 0], rig });
        k.ball(0.075, 1.04, 0.86 + Math.cos(a + 0.5) * 0.52, Math.sin(a + 0.5) * 0.52, { paint: HAZARD, skin: 'plain', rig, fine: true }, 1, 6);
      }
    },
  },

  // ---- Mechanical Engineering: gears, brass and legs ----
  rivetman: {
    base: (k) =>
      man(k, {
        pack: backpack(BRASS),
        gun: (m) => {
          m.box(0.32, 0.09, 0.08, 0.3, 0.56, 0.04, { paint: BRASS, skin: 'plain' });
          m.pipe(0.03, 0.03, 0.16, 0.52, 0.57, 0.04, { paint: BLACK, skin: 'plain' }, 6);
          m.tube(0.05, 0.05, 0.12, 0.24, 0.47, 0.04, { paint: DARK, skin: 'plain', fine: true }, 6);
        },
      }),
  },
  exoTrooper: {
    base: (k) => {
      man(k, { bulk: 1.25, uniform: { shade: 0.8 } });
      k.both((s) => {
        const rig = Kit.leg(0, 0.42, s > 0 ? 0 : 1, 0.7);
        k.box(0.08, 0.4, 0.07, 0, 0.24, s * 0.19, { paint: BRASS, rig });
        k.rod([0, 0.86, s * 0.27], [0.24, 0.62, s * 0.25], 0.055, { paint: STEEL, skin: 'plain' });
        k.block(0.24, 0.14, 0.16, 0.16, 0.12, 0, 0, 0.84, s * 0.26, { paint: 'body' });
        k.tube(0.05, 0.05, 0.3, -0.2, 0.7, s * 0.12, { paint: BRASS, skin: 'plain' }, 7);
      });
      // The launcher on the shoulder.
      k.pipe(0.085, 0.085, 0.75, 0.1, 0.98, 0.26, { paint: DARK, skin: 'plain' }, 8);
      k.pipe(0.11, 0.11, 0.12, 0.44, 0.98, 0.26, { paint: BRASS, skin: 'plain' }, 8);
    },
  },
  scrapCrawler: {
    // Six legs under a scoop and a bin.
    base: (k) => {
      for (const [i, x] of [-0.62, 0.02, 0.62].entries()) {
        k.both((s) => {
          const rig = Kit.leg(x, 0.62, (i + (s > 0 ? 0 : 1)) % 2, 0.35);
          k.rod([x, 0.62, s * 0.42], [x + 0.06, 0.8, s * 0.82], 0.06, { paint: STEEL, skin: 'plain', rig });
          k.rod([x + 0.06, 0.8, s * 0.82], [x, 0.04, s * 0.95], 0.05, { paint: DARK, skin: 'plain', rig });
          k.ball(0.085, x + 0.06, 0.8, s * 0.82, { paint: BRASS, skin: 'plain', rig }, 1, 7);
          k.box(0.16, 0.05, 0.14, x + 0.02, 0.03, s * 0.95, { paint: STEEL, rig });
        });
      }
      k.block(1.75, 0.3, 0.8, 1.6, 0.9, 0, 0, 0.62, 0);
      k.block(1.0, 0.46, 0.9, 1.12, 1.12, 0, -0.3, 0.98, 0, { skin: 'ribs', scale: 1.4 });
      k.box(1.0, 0.07, 0.98, -0.3, 1.18, 0, { paint: RUST, skin: 'scrap', scale: 1.3 });
      k.both((s) => k.box(1.1, 0.07, 0.06, -0.3, 1.21, s * 0.56, { paint: 'trim', skin: 'plain' }));
      k.block(0.5, 0.4, 0.66, 0.32, 0.5, -0.06, 0.6, 0.96, 0);
      k.block(0.04, 0.24, 0.52, 0.04, 0.42, -0.1, 0.84, 0.98, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
      // The claw in front.
      k.both((s) => k.rod([0.8, 0.6, s * 0.2], [1.16, 0.3, s * 0.28], 0.05, { paint: STEEL, skin: 'plain' }));
      k.block(0.3, 0.26, 0.8, 0.1, 0.8, -0.1, 1.14, 0.18, 0, { paint: DARK });
      exhaust(k, 0.28, 1.0, 0.4, 0.42);
      headlights(k, 0.86, 0.66, 0.26);
    },
  },
  strider: {
    base: (k) => {
      mechLegs(k, 0.66, 0.26, 1);
      k.box(0.32, 0.16, 0.44, 0, 0.68, 0, { paint: DARK });
    },
    top: (k) => {
      k.block(0.62, 0.34, 0.5, 0.42, 0.38, -0.06, 0.02, 0.96, 0);
      k.block(0.05, 0.2, 0.36, 0.05, 0.28, -0.08, 0.31, 0.98, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
      k.box(0.36, 0.06, 0.4, -0.08, 1.16, 0, { paint: 'trim' });
      k.box(0.14, 0.24, 0.34, -0.34, 0.96, 0, { paint: DARK, skin: 'vent', scale: 3 });
      k.both((s) => {
        k.block(0.34, 0.2, 0.15, 0.28, 0.12, 0, 0.04, 0.9, s * 0.36, { paint: 'trim' });
        k.pipe(0.05, 0.05, 0.5, 0.4, 0.9, s * 0.36, { paint: BLACK, skin: 'plain', ...recoil }, 7);
        k.pipe(0.07, 0.07, 0.1, 0.62, 0.9, s * 0.36, { paint: STEEL, skin: 'vent', scale: 5, ...recoil, fine: true }, 7);
      });
      aerial(k, -0.25, 1.15, 0.14, 0.45);
    },
  },
  bulwark: {
    base: (k) => {
      tankHull(k, 1.85, 1.3);
      // Gears on its flanks, as on everything this faction builds.
      k.both((s) => k.tube(0.13, 0.13, 0.05, 0.3, 0.46, s * 0.74, { paint: BRASS, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0], fine: true }));
    },
    top: (k) => {
      k.block(0.98, 0.34, 0.9, 0.72, 0.66, -0.06, -0.06, 0.82, 0);
      k.both((s) => {
        k.block(0.5, 0.24, 0.16, 0.42, 0.1, 0, -0.02, 0.8, s * 0.5, { paint: 'trim' });
        k.pipe(0.045, 0.045, 0.3, 0.28, 0.92, s * 0.42, { paint: BRASS, skin: 'plain', fine: true }, 6);
      });
      k.block(0.24, 0.26, 0.42, 0.16, 0.34, 0, 0.44, 0.82, 0, { paint: DARK });
      barrel(k, 0.46, 0.82, 0, 0.95, 0.075);
      hatch(k, -0.22, 1.02, 0.17);
      k.box(0.24, 0.14, 0.6, -0.5, 0.86, 0, { paint: DARK, skin: 'grate', fine: true });
      aerial(k, -0.4, 0.98, -0.28);
    },
  },
  hammerfallWalker: {
    base: (k) => {
      // Four braced legs.
      for (const [i, x] of [-0.42, 0.42].entries()) {
        k.both((s) => {
          const rig = Kit.leg(x * 0.6, 0.62, (i + (s > 0 ? 0 : 1)) % 2, 0.35);
          k.rod([x * 0.6, 0.62, s * 0.24], [x * 1.35, 0.74, s * 0.52], 0.075, { paint: 'body', rig });
          k.rod([x * 1.35, 0.74, s * 0.52], [x * 1.55, 0.06, s * 0.64], 0.055, { paint: STEEL, skin: 'plain', rig });
          k.ball(0.09, x * 1.35, 0.74, s * 0.52, { paint: BRASS, skin: 'plain', rig }, 1, 7);
          k.block(0.28, 0.08, 0.26, 0.18, 0.18, 0, x * 1.55, 0.04, s * 0.64, { paint: DARK, rig });
        });
      }
      k.block(0.9, 0.24, 0.6, 0.76, 0.5, 0, 0, 0.66, 0);
    },
    top: (k) => {
      k.tube(0.3, 0.26, 0.12, 0, 0.84, 0, { paint: 'trim' }, 12);
      k.both((s) => k.block(0.42, 0.4, 0.1, 0.24, 0.1, 0, -0.02, 1.04, s * 0.24));
      // A fat mortar pointing at the sky.
      k.pipe(0.17, 0.15, 1.05, 0.3, 1.32, 0, { paint: DARK, skin: 'plain', turn: [0, 0, 0.62], ...recoil }, 12);
      k.pipe(0.2, 0.2, 0.16, 0.66, 1.58, 0, { paint: BRASS, skin: 'plain', turn: [0, 0, 0.62], ...recoil }, 12);
      k.pipe(0.21, 0.21, 0.3, -0.04, 1.07, 0, { paint: STEEL, turn: [0, 0, 0.62], ...recoil }, 12);
      k.box(0.3, 0.3, 0.5, -0.36, 0.98, 0, { paint: 'body', skin: 'vent', scale: 2 });
    },
  },
  recoveryRig: {
    base: (k) => {
      k.tracks(1.95, 0.46, 0.32, 0.52);
      k.box(1.75, 0.2, 0.8, 0, 0.5, 0);
      cab(k, 0.6, 0.58, 0.56, 0.56, 0.94);
      k.box(1.0, 0.08, 1.08, -0.42, 0.64, 0, { paint: STEEL, skin: 'grate' });
      k.both((s) => k.box(1.0, 0.12, 0.05, -0.42, 0.74, s * 0.54, { paint: HAZARD, skin: 'hazard' }));
      // The crane at the back, with its hook.
      k.tube(0.17, 0.14, 0.26, -0.1, 0.8, 0.0, { paint: 'trim' });
      k.rod([-0.1, 0.88, 0], [-0.95, 1.55, 0], 0.075, { skin: 'panel' });
      k.rod([-0.3, 0.72, 0], [-0.55, 1.22, 0], 0.04, { paint: STEEL, skin: 'plain', fine: true });
      k.rod([-0.95, 1.55, 0], [-0.97, 0.98, 0], 0.015, { paint: BLACK, skin: 'plain' });
      k.box(0.12, 0.12, 0.08, -0.97, 0.94, 0, { paint: BRASS, skin: 'plain' });
      k.box(0.5, 0.2, 0.34, -0.5, 0.76, 0.25, { paint: RUST, skin: 'scrap' });
      k.both((s) => k.ball(0.06, 0.55, 1.18, s * 0.28, { paint: 0xffa020, skin: 'lamp', glow: true, fine: true }));
      // The dozer blade in front.
      k.block(0.08, 0.36, 1.24, 0.16, 1.24, -0.06, 1.06, 0.26, 0, { paint: STEEL });
    },
  },
  gyrocopter: {
    base: (k) => {
      k.block(0.95, 0.42, 0.5, 0.7, 0.36, -0.04, 0.22, 0.02, 0);
      k.block(0.4, 0.3, 0.4, 0.16, 0.26, -0.14, 0.62, 0.05, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
      k.pipe(0.1, 0.05, 1.05, -0.75, 0.1, 0, { turn: [0, PI, 0] });
      k.block(0.26, 0.44, 0.06, 0.14, 0.05, -0.1, -1.2, 0.34, 0, { paint: 'trim' });
      k.box(0.24, 0.04, 0.66, -1.12, 0.12, 0, { paint: 'trim' });
      k.block(0.36, 0.06, 1.5, 0.24, 1.44, -0.03, 0.12, -0.04, 0);
      k.both((s) => {
        k.pipe(0.11, 0.11, 0.55, 0.22, -0.14, s * 0.66, { paint: DARK, skin: 'plain' }, 8);
        k.pipe(0.12, 0.04, 0.12, 0.54, -0.14, s * 0.66, { paint: BRASS, skin: 'plain' }, 8);
        k.rod([0.4, -0.12, s * 0.2], [0.42, -0.42, s * 0.36], 0.03, { paint: DARK, fine: true });
        k.pipe(0.035, 0.035, 0.75, 0.2, -0.42, s * 0.36, { paint: STEEL, skin: 'plain', fine: true }, 5);
      });
      k.pipe(0.17, 0.2, 0.3, -0.24, 0.16, 0, { paint: BRASS, skin: 'vent', scale: 3 });
      k.tube(0.05, 0.04, 0.34, 0.1, 0.38, 0, { paint: STEEL, skin: 'plain' });
      rotor(k, 0.1, 0.58, 0, 1.05, 3.4, 4);
    },
  },
  colossusWalker: {
    base: (k) => {
      mechLegs(k, 1.28, 0.5, 2, { paint: DARK });
      k.block(0.7, 0.34, 1.12, 0.6, 0.9, 0, 0, 1.36, 0, { paint: STEEL });
      k.both((s) => k.tube(0.2, 0.2, 0.1, 0, 1.32, s * 0.66, { paint: BRASS, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }));
    },
    top: (k) => {
      k.tube(0.36, 0.34, 0.12, 0, 1.56, 0, { paint: DARK }, 12);
      k.block(1.2, 0.72, 1.06, 0.9, 0.82, -0.08, 0, 1.98, 0);
      k.block(0.36, 0.36, 0.5, 0.2, 0.36, -0.05, 0.62, 2.1, 0, { paint: 'trim' });
      k.block(0.05, 0.12, 0.38, 0.05, 0.34, -0.03, 0.8, 2.14, 0, { paint: 0xffb648, skin: 'lamp', glow: true });
      k.box(0.3, 0.5, 0.8, -0.62, 1.98, 0, { paint: DARK, skin: 'vent', scale: 2 });
      k.both((s) => {
        k.block(0.66, 0.42, 0.34, 0.54, 0.26, 0, -0.02, 2.24, s * 0.74, { paint: 'trim' });
        k.block(0.7, 0.4, 0.34, 0.6, 0.3, 0, 0.1, 1.78, s * 0.78);
        barrel(k, 0.42, 1.76, s * 0.78, 1.1, 0.1);
        // Flak guns on the shoulders.
        k.pipe(0.05, 0.05, 0.75, 0.1, 2.72, s * 0.14, { paint: BLACK, skin: 'plain', turn: [0, 0, 0.75] }, 7);
        exhaust(k, -0.62, 2.2, s * 0.26, 0.45);
      });
      k.box(0.3, 0.2, 0.46, -0.16, 2.44, 0, { paint: STEEL });
    },
  },

  // ---- Electrical Engineering: coils and insulators ----
  voltRifleman: {
    base: (k) =>
      man(k, {
        uniform: { shade: 0.9 },
        pack: (m) => {
          m.box(0.14, 0.28, 0.24, -0.18, 0.64, 0, { paint: 0x24386e });
          m.both((s) => m.tube(0.02, 0.02, 0.2, -0.18, 0.86, s * 0.07, { paint: COPPER, skin: 'plain' }, 5));
        },
        gun: (m) => {
          m.box(0.4, 0.06, 0.05, 0.34, 0.56, 0.04, { paint: DARK, skin: 'plain' });
          m.ball(0.05, 0.57, 0.56, 0.04, { paint: SPARK, skin: 'lamp', glow: true }, 1, 6);
        },
      }),
  },
  coilgunner: {
    base: (k) =>
      man(k, {
        bulk: 1.1,
        pack: backpack(0x24386e),
        gun: (m) => {
          coil(m, 0.42, 0.6, 0.05, 0.6, 0.055, 5);
          m.both((s) => m.box(0.7, 0.025, 0.02, 0.45, 0.6, 0.05 + s * 0.05, { paint: STEEL, skin: 'plain' }));
          m.ball(0.035, 0.78, 0.6, 0.05, { paint: SPARK, skin: 'lamp', glow: true }, 1, 5);
        },
      }),
  },
  inductionHauler: {
    base: (k) => {
      wheels(k, [-0.7, -0.05, 0.6], 0.29, 0.24, 0.54);
      k.box(1.95, 0.16, 0.74, 0, 0.46, 0, { paint: DARK });
      cab(k, 0.68, 0.5, 0.52, 0.6, 1.04);
      k.block(1.2, 0.5, 1.08, 1.26, 1.2, 0, -0.34, 0.84, 0, { skin: 'panel' });
      k.box(1.14, 0.07, 1.06, -0.34, 1.07, 0, { paint: RUST, skin: 'scrap', scale: 1.3 });
      k.both((s) => k.box(1.28, 0.08, 0.06, -0.34, 1.1, s * 0.6, { paint: 'trim', skin: 'plain' }));
      // The lifting magnet on its arm.
      k.rod([0.34, 1.0, 0], [0.5, 1.42, 0], 0.06, { paint: 'trim' });
      k.rod([0.5, 1.42, 0], [1.22, 1.1, 0], 0.05, { paint: 'trim' });
      k.rod([1.22, 1.1, 0], [1.22, 0.66, 0], 0.02, { paint: BLACK, skin: 'plain' });
      k.tube(0.24, 0.24, 0.12, 1.22, 0.6, 0, { paint: DARK, skin: 'hub', scale: 'fit' }, 12);
      k.tube(0.2, 0.2, 0.03, 1.22, 0.53, 0, { paint: SPARK, skin: 'lamp', glow: true }, 12);
    },
  },
  arcRover: {
    base: (k) => {
      wheels(k, [-0.52, 0.52], 0.27, 0.22, 0.46);
      k.block(1.4, 0.24, 0.72, 1.2, 0.62, 0, 0, 0.44, 0);
      k.block(0.5, 0.18, 0.62, 0.2, 0.5, -0.12, 0.5, 0.62, 0);
      k.block(0.05, 0.18, 0.5, 0.05, 0.4, -0.08, 0.3, 0.7, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
      k.both((s) => {
        k.box(0.5, 0.06, 0.28, 0.52, 0.6, s * 0.46, { paint: 'trim' });
        k.box(0.5, 0.06, 0.28, -0.52, 0.6, s * 0.46, { paint: 'trim' });
        // Roll cage.
        k.rod([0.22, 0.6, s * 0.3], [-0.05, 0.92, s * 0.26], 0.028, { paint: DARK, skin: 'plain', fine: true });
        k.rod([-0.05, 0.92, s * 0.26], [-0.6, 0.6, s * 0.3], 0.028, { paint: DARK, skin: 'plain', fine: true });
      });
      headlights(k, 0.72, 0.48, 0.26);
      k.box(0.06, 0.14, 0.7, 0.78, 0.34, 0, { paint: DARK });
    },
    top: (k) => {
      k.tube(0.2, 0.17, 0.12, -0.2, 0.78, 0, { paint: 'trim' });
      coil(k, 0.1, 0.94, 0, 0.62, 0.085, 5, recoil);
      k.both((s) => k.rod([0.38, 0.94, 0], [0.62, 0.94, s * 0.12], 0.025, { paint: STEEL, skin: 'plain', ...recoil }));
      k.ball(0.055, 0.56, 0.94, 0, { paint: SPARK, skin: 'lamp', glow: true, ...recoil }, 1, 7);
      k.box(0.22, 0.2, 0.26, -0.36, 0.94, 0);
    },
  },
  stormcoilTank: {
    base: (k) => tankHull(k, 1.85, 1.28),
    top: (k) => {
      k.block(0.95, 0.3, 0.86, 0.7, 0.62, -0.05, -0.08, 0.8, 0);
      k.both((s) => {
        coil(k, 0.42, 0.88, s * 0.2, 0.95, 0.095, 6, recoil);
        k.ball(0.075, 0.92, 0.88, s * 0.2, { paint: SPARK, skin: 'lamp', glow: true, ...recoil }, 1, 7);
        k.block(0.4, 0.2, 0.14, 0.34, 0.1, 0, -0.1, 0.8, s * 0.47, { paint: 'trim' });
      });
      // A storm coil standing on the back, with its rings.
      k.tube(0.1, 0.08, 0.5, -0.4, 1.15, 0, { paint: DARK, skin: 'plain' });
      for (const [y, r] of [[1.08, 0.17], [1.2, 0.15], [1.32, 0.13]] as const) k.ring(r, 0.028, -0.4, y, 0, { paint: COPPER, skin: 'plain' });
      k.ball(0.09, -0.4, 1.44, 0, { paint: SPARK, skin: 'lamp', glow: true }, 1, 8);
      hatch(k, -0.06, 0.97, 0.18, 0.12);
    },
  },
  empVan: {
    base: (k) => {
      wheels(k, [-0.56, 0.56], 0.26, 0.22, 0.48);
      k.box(1.75, 0.14, 0.72, 0, 0.4, 0, { paint: DARK });
      cab(k, 0.62, 0.42, 0.52, 0.62, 0.98);
      k.block(1.1, 0.56, 0.98, 1.04, 0.9, 0, -0.28, 0.76, 0);
      k.both((s) => {
        k.box(0.9, 0.14, 0.03, -0.28, 0.72, s * 0.485, { paint: 'trim', skin: 'plain' });
        k.box(0.3, 0.2, 0.03, -0.5, 0.9, s * 0.465, { paint: DARK, skin: 'vent', scale: 4, fine: true });
      });
      // The pulse dish, with rings that glow, turning.
      const rig = Kit.rotor(-0.28, 0, 0.3);
      k.tube(0.14, 0.12, 0.16, -0.28, 1.1, 0, { paint: DARK });
      k.tube(0.16, 0.42, 0.16, -0.28, 1.24, 0, { paint: STEEL, skin: 'panel', rig }, 14);
      k.ring(0.4, 0.035, -0.28, 1.33, 0, { paint: SPARK, skin: 'lamp', glow: true, rig }, 16);
      k.ring(0.22, 0.03, -0.28, 1.36, 0, { paint: COPPER, skin: 'plain', rig });
      k.tube(0.03, 0.02, 0.32, -0.28, 1.46, 0, { paint: COPPER, skin: 'plain' });
      k.ball(0.055, -0.28, 1.64, 0, { paint: SPARK, skin: 'lamp', glow: true }, 1, 7);
    },
  },
  staticDrone: {
    base: (k) => {
      k.tube(0.26, 0.36, 0.14, 0, -0.07, 0, {}, 12);
      k.dome(0.32, 0, 0.0, 0, {}, 0.6, 12);
      k.tube(0.13, 0.1, 0.05, 0, 0.19, 0, { paint: 'trim' }, 8);
      k.ball(0.09, 0.28, -0.05, 0, { paint: SPARK, skin: 'lamp', glow: true }, 1, 7);
      for (const sx of [1, -1]) {
        for (const sz of [1, -1]) {
          k.rod([sx * 0.2, 0, sz * 0.2], [sx * 0.53, 0.04, sz * 0.53], 0.04, { paint: 'trim' });
          k.tube(0.07, 0.07, 0.14, sx * 0.53, 0.06, sz * 0.53, { paint: DARK });
          rotor(k, sx * 0.53, 0.13, sz * 0.53, 0.34, 6 * sx * sz, 2);
        }
      }
      k.both((s) => k.rod([0.1, -0.12, s * 0.12], [0.46, -0.24, s * 0.1], 0.025, { paint: COPPER, skin: 'plain' }));
    },
  },
  railgunCarriage: {
    base: (k) => {
      k.tracks(2.4, 0.46, 0.34, 0.56, -0.05, 6);
      k.block(2.2, 0.26, 0.86, 2.0, 0.8, 0, -0.05, 0.5, 0);
      k.block(2.2, 0.1, 1.42, 2.1, 1.34, 0, -0.05, 0.62, 0);
      cab(k, 0.82, 0.62, 0.42, 0.42, 0.7);
      k.both((s) => k.box(1.3, 0.16, 0.05, -0.2, 0.5, s * 0.75, { paint: 'trim' }));
      k.box(0.4, 0.2, 0.9, -0.95, 0.76, 0, { paint: DARK, skin: 'vent', scale: 2 });
    },
    top: (k) => {
      k.tube(0.34, 0.3, 0.16, -0.35, 0.76, 0, { paint: 'trim' }, 12);
      k.block(0.9, 0.42, 0.66, 0.74, 0.52, 0, -0.45, 1.04, 0);
      // Two rails and the brackets that hold them, glowing between.
      k.both((s) => k.box(2.5, 0.14, 0.09, 0.7, 1.24, s * 0.12, { paint: DARK, skin: 'plain', ...recoil }));
      k.box(2.2, 0.05, 0.12, 0.6, 1.23, 0, { paint: SPARK, skin: 'lamp', glow: true, ...recoil });
      for (const x of [0.05, 0.55, 1.05, 1.55]) k.block(0.14, 0.26, 0.42, 0.1, 0.34, 0, x, 1.23, 0, { paint: x > 1 ? 'trim' : STEEL, ...recoil });
      k.both((s) => {
        k.pipe(0.12, 0.12, 0.62, -0.5, 1.36, s * 0.17, { paint: 'trim', skin: 'plain' }, 9);
        k.pipe(0.125, 0.125, 0.06, -0.5, 1.36, s * 0.17, { paint: SPARK, skin: 'lamp', glow: true, fine: true }, 9);
      });
    },
  },

  // ---- Chemical Engineering: tanks, pipes and masks ----
  maskedTrooper: { base: (k) => man(k, { head: 'mask', gun: rifle(0.36), pack: tanks('trim') }) },
  sprayer: {
    base: (k) =>
      man(k, {
        head: 'mask',
        uniform: { shade: 0.85 },
        pack: (m) => {
          m.tube(0.13, 0.13, 0.36, -0.21, 0.68, 0, { paint: ACID, skin: 'plain' }, 9);
          m.dome(0.13, -0.21, 0.86, 0, { paint: STEEL, skin: 'plain' }, 0.7, 8);
          m.tube(0.137, 0.137, 0.05, -0.21, 0.66, 0, { paint: BLACK, skin: 'plain' }, 9);
        },
        gun: (m) => {
          m.pipe(0.03, 0.03, 0.5, 0.4, 0.55, 0.04, { paint: STEEL, skin: 'plain' }, 6);
          m.pipe(0.03, 0.075, 0.1, 0.68, 0.55, 0.04, { paint: 'trim', skin: 'plain' }, 7);
        },
      }),
  },
  acidGrenadier: {
    base: (k) =>
      man(k, {
        head: 'mask',
        bulk: 1.12,
        pack: backpack('trim'),
        gun: (m) => {
          m.pipe(0.055, 0.055, 0.42, 0.34, 0.58, 0.05, { paint: DARK, skin: 'plain' }, 8);
          m.tube(0.09, 0.09, 0.1, 0.26, 0.56, 0.05, { paint: ACID, skin: 'plain', turn: [0, 0, PI / 2] }, 8);
          m.both((s) => m.ball(0.05, 0.1, 0.45, s * 0.16, { paint: ACID, skin: 'lamp', glow: true }, 1, 6));
        },
      }),
  },
  stimRunner: {
    base: (k) =>
      man(k, {
        head: 'hood',
        bulk: 0.92,
        bare: true,
        gun: rifle(0.24),
        pack: (m) => m.both((s) => m.tube(0.035, 0.035, 0.2, -0.13, 0.7, s * 0.06, { paint: 0xff5ad0, skin: 'lamp', glow: true }, 6)),
      }),
  },
  catalyzedBruiser: {
    base: (k) => {
      man(k, { head: 'mask', bulk: 1.5, bare: true, uniform: { shade: 0.75 } });
      k.both((s) => {
        k.ball(0.13, 0, 0.74, s * 0.29, { paint: 'body', skin: 'plain' }, 0.9, 8);
        k.rod([0.02, 0.7, s * 0.31], [0.26, 0.44, s * 0.28], 0.085, { paint: 0x9fc46a, skin: 'plain' });
        k.box(0.17, 0.16, 0.16, 0.3, 0.42, s * 0.28, { paint: DARK, skin: 'panel', scale: 4 });
        k.rod([-0.12, 0.8, s * 0.1], [0.02, 0.72, s * 0.3], 0.022, { paint: ACID, skin: 'lamp', glow: true, fine: true });
      });
    },
  },
  apexMutant: {
    base: (k) => {
      // Drawn larger than other soldiers (by the scene).
      man(k, { head: 'hood', bulk: 1.6, bare: true, uniform: { shade: 0.6 } });
      k.both((s) => {
        k.ball(0.16, -0.02, 0.76, s * 0.31, { paint: 0x7fae4a, skin: 'plain' }, 0.95, 9);
        k.rod([0, 0.72, s * 0.35], [0.2, 0.42, s * 0.4], 0.105, { paint: 0x8fbe5a, skin: 'plain' });
        k.ball(0.12, 0.24, 0.34, s * 0.4, { paint: 0x7fae4a, skin: 'plain' }, 0.9, 8);
        k.block(0.2, 0.1, 0.24, 0.1, 0.12, 0, -0.04, 0.88, s * 0.32, { paint: 'trim' });
        for (const x of [-0.12, 0.04]) k.tube(0.03, 0.004, 0.13, x, 0.96, s * 0.3, { paint: STEEL, skin: 'plain' }, 5);
      });
      k.tube(0.08, 0.08, 0.26, -0.27, 0.72, 0, { paint: ACID, skin: 'lamp', glow: true }, 8);
    },
  },
  slurryTanker: {
    base: (k) => {
      wheels(k, [-0.75, -0.3, 0.66], 0.27, 0.24, 0.54);
      k.box(1.95, 0.16, 0.74, -0.02, 0.42, 0, { paint: DARK });
      cab(k, 0.74, 0.46, 0.5, 0.6, 1.02);
      vessel(k, -0.34, 0.92, 0, 0.86, 0.42);
      k.tube(0.13, 0.13, 0.12, -0.34, 1.36, 0, { paint: STEEL });
      k.both((s) => k.box(1.2, 0.05, 0.12, -0.34, 0.62, s * 0.5, { paint: STEEL, skin: 'grate', scale: 3 }));
      // The suction pipe that takes up the scrap slurry.
      k.rod([0.12, 1.24, 0.2], [0.9, 1.34, 0.36], 0.06, { paint: BLACK, skin: 'plain' });
      k.rod([0.9, 1.34, 0.36], [1.16, 0.3, 0.3], 0.06, { paint: BLACK, skin: 'plain' });
      k.tube(0.14, 0.08, 0.14, 1.17, 0.24, 0.3, { paint: 'trim', skin: 'plain' });
      k.box(0.05, 0.24, 0.8, -0.98, 0.6, 0, { paint: HAZARD, skin: 'hazard' });
    },
  },
  fumeCarrier: {
    base: (k) => {
      wheels(k, [-0.66, 0, 0.62], 0.25, 0.22, 0.5);
      k.block(1.85, 0.44, 0.96, 1.7, 0.84, 0, 0, 0.6, 0);
      k.block(0.5, 0.26, 0.86, 0.22, 0.7, -0.14, 0.74, 0.9, 0);
      k.block(0.05, 0.16, 0.6, 0.05, 0.5, -0.09, 0.9, 0.92, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
      k.both((s) => {
        k.pipe(0.22, 0.22, 1.1, -0.28, 1.0, s * 0.25, { paint: 'trim', skin: 'panel' }, 12);
        k.ball(0.22, -0.83, 1.0, s * 0.25, { paint: 'trim', skin: 'plain' }, 1, 10);
        k.pipe(0.075, 0.1, 0.24, -1.0, 0.62, s * 0.26, { paint: DARK, skin: 'plain', turn: [0, PI, 0] }, 8);
        k.box(0.4, 0.14, 0.03, 0.1, 0.62, s * 0.49, { paint: DARK, skin: 'vent', scale: 4, fine: true });
      });
      k.ball(0.06, 0.55, 1.08, 0, { paint: ACID, skin: 'lamp', glow: true, fine: true });
      headlights(k, 0.94, 0.6, 0.32);
    },
  },
  corroder: {
    base: (k) => tankHull(k, 1.85, 1.28),
    top: (k) => {
      k.block(0.72, 0.3, 0.8, 0.6, 0.6, 0, 0.06, 0.8, 0);
      // Acid in a glass tank behind the gun.
      k.pipe(0.24, 0.24, 0.6, -0.42, 0.98, 0, { paint: ACID, skin: 'lamp', glow: true, turn: [0, PI / 2, 0] }, 12);
      k.both((s) => {
        k.pipe(0.27, 0.27, 0.08, -0.42, 0.98, s * 0.3, { paint: 'trim', skin: 'panel', turn: [0, PI / 2, 0] }, 12);
        k.rod([-0.3, 1.1, s * 0.2], [0.3, 0.92, s * 0.1], 0.03, { paint: BLACK, skin: 'plain', fine: true });
      });
      k.pipe(0.12, 0.09, 0.8, 0.72, 0.84, 0, { paint: STEEL, skin: 'plain', ...recoil }, 10);
      k.pipe(0.09, 0.16, 0.18, 1.16, 0.84, 0, { paint: 'trim', skin: 'plain', ...recoil }, 10);
      hatch(k, 0.02, 0.98, 0.2, 0.12);
    },
  },
  canisterMortarTruck: {
    base: (k) => {
      wheels(k, [-0.68, -0.2, 0.62], 0.26, 0.22, 0.52);
      k.box(1.85, 0.16, 0.74, -0.02, 0.42, 0, { paint: DARK });
      cab(k, 0.68, 0.46, 0.52, 0.6, 1.0);
      k.box(1.16, 0.12, 1.04, -0.34, 0.56, 0);
      // Shells in a rack.
      for (const z of [-0.38, 0.38]) for (const x of [-0.74, -0.56]) k.tube(0.08, 0.08, 0.26, x, 0.74, z, { paint: ACID, skin: 'plain' }, 7);
    },
    top: (k) => {
      k.tube(0.3, 0.26, 0.14, -0.24, 0.68, 0, { paint: 'trim' }, 12);
      k.both((s) => k.block(0.34, 0.34, 0.08, 0.2, 0.08, 0, -0.24, 0.88, s * 0.24));
      for (const z of [-0.11, 0.11]) {
        k.pipe(0.1, 0.1, 0.95, 0.08, 1.2, z, { paint: DARK, skin: 'plain', turn: [0, 0, 0.65], ...recoil }, 9);
        k.pipe(0.125, 0.125, 0.1, 0.42, 1.46, z, { paint: 'trim', skin: 'plain', turn: [0, 0, 0.65], ...recoil }, 9);
      }
    },
  },
  cropDuster: {
    base: (k) => {
      k.pipe(0.13, 0.2, 1.1, -0.35, 0, 0, {}, 10);
      k.pipe(0.2, 0.17, 0.6, 0.5, 0, 0, {}, 10);
      k.pipe(0.12, 0.05, 0.14, 0.86, 0, 0, { paint: STEEL, skin: 'plain' }, 8);
      // The propeller, a disc of turning blades.
      const rig = Kit.drill(0, 5);
      k.box(0.03, 1.0, 0.08, 0.92, 0, 0, { paint: BLACK, skin: 'plain', rig });
      k.box(0.03, 0.08, 1.0, 0.92, 0, 0, { paint: BLACK, skin: 'plain', rig });
      k.block(0.46, 0.05, 2.4, 0.4, 2.34, 0, 0.3, 0.42, 0);
      k.block(0.46, 0.05, 2.1, 0.4, 2.04, 0, 0.26, -0.16, 0);
      k.both((s) => {
        k.box(0.46, 0.055, 0.3, 0.3, 0.422, s * 0.98, { paint: 'trim' });
        for (const x of [0.14, 0.44]) k.rod([x, -0.14, s * 0.82], [x, 0.42, s * 0.86], 0.02, { paint: DARK, fine: true });
        k.rod([0.35, 0.12, s * 0.12], [0.3, 0.42, s * 0.3], 0.022, { paint: DARK });
        k.rod([0.45, -0.16, s * 0.14], [0.5, -0.44, s * 0.32], 0.028, { paint: DARK });
        k.wheel(0.1, 0.07, 0.5, s * 0.33, -0.46);
      });
      k.block(0.3, 0.16, 0.24, 0.16, 0.16, -0.04, 0.05, 0.22, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
      k.box(0.26, 0.04, 0.84, -0.82, 0.05, 0, { paint: 'body' });
      k.block(0.28, 0.4, 0.04, 0.16, 0.03, -0.07, -0.84, 0.26, 0, { paint: 'trim' });
      // The spray boom and its tank.
      k.pipe(0.02, 0.02, 2.3, 0.02, -0.26, 0, { paint: STEEL, skin: 'plain', turn: [0, PI / 2, 0] }, 5);
      k.pipe(0.13, 0.13, 0.6, 0.12, -0.26, 0, { paint: ACID, skin: 'plain' }, 8);
    },
  },
};

/** What stands about after a vehicle was destroyed: a burnt hull with its turret blown askew. */
export function wreckModel(k: Kit): void {
  const burnt: Look = { paint: 0x2b2623, skin: 'scrap', scale: 1.4 };
  k.block(1.5, 0.34, 0.95, 1.2, 0.8, -0.05, 0, 0.3, 0, burnt);
  k.both((s) => k.block(1.4, 0.3, 0.26, 1.2, 0.26, 0, 0.05 * s, 0.16, s * 0.55, { ...burnt, paint: BLACK, turn: [0, 0.06 * s, 0.05] }));
  k.block(0.62, 0.24, 0.6, 0.44, 0.44, 0, -0.18, 0.56, 0.12, { ...burnt, turn: [0.25, 0.6, 0.12] });
  k.pipe(0.05, 0.05, 0.7, 0.42, 0.52, 0.34, { paint: 0x4a3a30, skin: 'plain', turn: [0, -0.6, -0.25] }, 6);
  k.wheel(0.2, 0.12, 0.85, 0.7, 0.1, { turn: [1.2, 0, 0] });
  k.box(0.3, 0.05, 0.4, -0.7, 0.05, -0.75, { ...burnt, paint: RUST, turn: [0.1, 0.8, 0] });
}

/** A finished Pillbox hanging below a Sky Crane. */
export function slungPillbox(k: Kit): void {
  k.block(1.0, 0.5, 1.0, 0.8, 0.8, 0, 0, 0.25, 0, { paint: CONCRETE, skin: 'concrete' });
  k.both((s) => k.both((t) => k.rod([0.4 * s, 0.5, 0.4 * t], [0, 1.45, 0], 0.012, { paint: BLACK, skin: 'plain' })));
}
