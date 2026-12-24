import { BLACK, BRASS, CONCRETE, COPPER, DARK, GLASS, HAZARD, Kit, LIGHT, RUST, STEEL, type Look } from '../kit';

/** What is bolted, strapped and hung on the vehicles: tools, stowage, rails, hoses and lights. */

const PI = Math.PI;
const recoil = { rig: Kit.recoil };
const fine = (look: Look): Look => ({ ...look, fine: true });
const tiny = (look: Look): Look => ({ ...look, tiny: true });
const PIPE: Look = { paint: STEEL, skin: 'plain' };
const CANVAS = 0x6f6a52;

/** Fenders over wheels at the given spots. */
function fenders(k: Kit, at: readonly number[], r: number, wide: number, z: number, look: Look = {}): void {
  k.both((s) =>
    at.forEach((x) => {
      k.box(r * 1.5, 0.035, wide + 0.05, x, r * 2 + 0.07, s * z, look);
      k.both((t) => k.box(0.035, r * 0.55, wide + 0.05, x + t * (r * 0.92), r * 2 - r * 0.16, s * z, fine({ ...look, turn: [0, 0, t * 0.5] })));
    }),
  );
}

/** Mirrors, wipers, steps, door handles, a bumper and roof lights for a cab as `cab` in units.ts builds it. */
function cabParts(k: Kit, x: number, y: number, long: number, tall: number, wide: number): void {
  k.both((s) => {
    k.rod([x + long * 0.3, y + tall * 0.62, s * wide * 0.47], [x + long * 0.36, y + tall * 0.74, s * wide * 0.6], 0.012, fine({ paint: BLACK, skin: 'plain' }));
    k.box(0.03, 0.13, 0.07, x + long * 0.36, y + tall * 0.68, s * wide * 0.61, fine({ paint: BLACK, skin: 'plain' }));
    k.box(long * 0.4, 0.03, 0.09, x - long * 0.05, y - 0.02, s * wide * 0.53, fine({ paint: STEEL, skin: 'grate', scale: 8 }));
    k.box(0.07, 0.018, 0.02, x - long * 0.2, y + tall * 0.44, s * wide * 0.505, tiny(PIPE));
    k.box(0.05, 0.05, 0.08, x + long * 0.5, y + tall * 0.1, s * wide * 0.44, tiny({ paint: 0xffa020, skin: 'lamp', glow: true }));
    k.rod([x + long * 0.46, y + tall * 0.6, s * wide * 0.1], [x + long * 0.34, y + tall * 0.84, s * wide * 0.26], 0.008, tiny({ paint: BLACK, skin: 'plain' }));
  });
  k.box(0.09, 0.09, wide * 1.04, x + long * 0.55, y - 0.02, 0, { paint: DARK, skin: 'hull', scale: 3 });
  k.block(0.14, 0.03, wide * 0.8, 0.1, wide * 0.74, 0, x + long * 0.24, y + tall * 1.015, 0, fine({ paint: 'trim', skin: 'plain' }));
  for (const z of [-0.3, -0.1, 0.1, 0.3]) k.box(0.04, 0.045, 0.08, x + long * 0.3, y + tall * 1.05, z * wide, tiny({ paint: LIGHT, skin: 'lamp', glow: true }));
}

/** A jerry can. */
function can(k: Kit, x: number, y: number, z: number, paint: number = CANVAS): void {
  k.box(0.13, 0.16, 0.07, x, y, z, fine({ paint, skin: 'panel', scale: 6 }));
  k.box(0.05, 0.03, 0.03, x + 0.02, y + 0.09, z, tiny({ paint: BLACK, skin: 'plain' }));
}

/** A rolled tarpaulin lying across, with two straps. */
function roll(k: Kit, x: number, y: number, z: number, long: number, r = 0.06): void {
  k.tube(r, r, long, x, y, z, fine({ paint: CANVAS, skin: 'cloth', scale: 3, turn: [PI / 2, 0, 0] }), 8);
  k.both((s) => k.tube(r * 1.1, r * 1.1, 0.03, x, y, z + s * long * 0.3, tiny({ paint: BLACK, skin: 'plain', turn: [PI / 2, 0, 0] }), 8));
}

/** A crate with a lid. */
function crate(k: Kit, x: number, y: number, z: number, a: number, h: number, b: number, paint: number = 0x6b6f4e): void {
  k.box(a, h, b, x, y, z, fine({ paint, skin: 'panel', scale: 4 }));
  k.box(a * 1.05, h * 0.16, b * 1.05, x, y + h * 0.42, z, tiny({ paint, shade: 0.8, skin: 'plain' }));
}

/** A rail round an edge along x at `z`, on posts. */
function rail(k: Kit, x0: number, x1: number, y: number, z: number, tall = 0.12, posts = 3): void {
  k.rod([x0, y + tall, z], [x1, y + tall, z], 0.012, fine(PIPE));
  for (let n = 0; n < posts; n++) {
    const x = x0 + ((x1 - x0) * n) / (posts - 1);
    k.rod([x, y, z], [x, y + tall, z], 0.01, tiny(PIPE));
  }
}

/** Spare track links in a row. */
function links(k: Kit, x: number, y: number, z: number, n: number, turn: readonly [number, number, number] = [0, 0, 0]): void {
  for (let i = 0; i < n; i++) k.box(0.1, 0.05, 0.17, x + i * 0.115, y, z, fine({ paint: 0x4a453e, skin: 'track', scale: 4, turn }));
}

/** What every tank of tankHull carries: tow cable, spade, spare links, mudguards, tail lights. */
function tankParts(k: Kit, long: number, wide: number): void {
  k.both((s) => {
    k.block(0.26, 0.04, 0.36, 0.2, 0.36, -0.03, long * 0.45, 0.545, s * (wide / 2 - 0.12), {});
    k.box(0.04, 0.12, 0.36, long * 0.535, 0.48, s * (wide / 2 - 0.12), fine({ paint: DARK, skin: 'plain', turn: [0, 0, 0.3] }));
    k.box(0.05, 0.08, 0.08, long * 0.455, 0.36, s * 0.22, tiny(PIPE));
    // Plates along the skirt with gaps between them.
    for (const t of [-0.3, -0.1, 0.1, 0.27]) k.box(long * 0.185, 0.2, 0.035, long * t - 0.04, 0.45, s * (wide / 2 + 0.085), { paint: 'trim', skin: 'hull', scale: 3 });
  });
  k.rod([-long * 0.12, 0.65, wide / 2 - 0.02], [long * 0.3, 0.64, wide / 2 - 0.02], 0.014, fine({ paint: 0x9a7444, skin: 'plain' }));
  k.box(0.13, 0.02, 0.1, long * 0.34, 0.64, wide / 2 - 0.02, tiny(PIPE));
  k.ring(0.09, 0.016, -long * 0.38, 0.69, -wide * 0.33, fine({ paint: 0x3a3a38, skin: 'webbing', scale: 8 }), 14);
  links(k, long * 0.33, 0.61, 0, 1, [0, 0, -0.42]);
  k.both((s) => k.tube(0.055, 0.055, 0.2, -long * 0.47, 0.6, s * 0.16, fine({ paint: STEEL, skin: 'vent', scale: 6, turn: [0, 0, PI / 2] }), 8));
}

/** A machine gun on a ring, for a turret's roof. */
function roofGun(k: Kit, x: number, y: number, z: number): void {
  k.rod([x, y, z], [x, y + 0.1, z], 0.02, fine(PIPE));
  k.box(0.2, 0.06, 0.05, x + 0.04, y + 0.13, z, fine({ paint: 0x2c2e31, skin: 'plain' }));
  k.pipe(0.014, 0.014, 0.28, x + 0.27, y + 0.135, z, fine({ paint: 0x2c2e31, skin: 'plain' }), 6);
  k.box(0.09, 0.08, 0.07, x + 0.02, y + 0.1, z + 0.07, tiny({ paint: CANVAS, skin: 'plain' }));
}

/** Smoke grenade tubes on both cheeks of a turret. */
function smokeTubes(k: Kit, x: number, y: number, z: number): void {
  k.both((s) => {
    for (const t of [0, 1, 2]) k.pipe(0.03, 0.03, 0.11, x - t * 0.05, y + t * 0.022, s * (z + t * 0.03), fine({ paint: DARK, skin: 'plain', turn: [0, -s * 0.5, 0.35] }), 7);
  });
}

export const FITTINGS: Record<string, { base?: (k: Kit) => void; top?: (k: Kit) => void }> = {
  dumpHauler: {
    base: (k) => {
      cabParts(k, 0.74, 0.46, 0.55, 0.62, 1.05);
      fenders(k, [0.66], 0.28, 0.24, 0.55);
      k.both((s) => {
        for (const x of [-0.8, -0.34, 0.12]) k.box(0.08, 0.5, 0.06, x, 0.86, s * 0.655, { ...{ shade: 0.86 }, turn: [s * 0.17, 0, 0] });
        k.pipe(0.12, 0.12, 0.42, 0.2, 0.42, s * 0.42, fine({ paint: STEEL, skin: 'panel', scale: 3 }), 10);
        k.rod([0.05, 0.5, s * 0.2], [-0.45, 0.62, s * 0.2], 0.045, fine(PIPE));
      });
      for (const [n, [x, z, r]] of ([[-0.7, 0.28, 0.17], [-0.25, -0.3, 0.2], [0.05, 0.26, 0.15], [-0.62, -0.3, 0.14], [-0.3, 0.12, 0.16]] as const).entries()) k.lump(r, x, 1.13, z, { paint: n % 2 ? STEEL : RUST, skin: 'scrap', scale: 2 }, 0.65, n + 3);
      k.rod([-0.7, 1.1, 0.1], [-0.1, 1.32, -0.35], 0.025, fine({ paint: RUST, skin: 'plain' }));
      k.box(0.03, 0.14, 0.3, 1.075, 0.5, 0, tiny({ paint: 0xeae6d6, skin: 'plain' }));
    },
  },
  compactor: {
    base: (k) => {
      k.both((s) => {
        k.box(0.5, 0.035, 0.38, -0.6, 0.74, s * 0.5, {});
        rail(k, -0.92, -0.32, 0.8, s * 0.42, 0.12);
        k.rod([0.0, 0.55, s * 0.5], [0.45, 0.46, s * 0.62], 0.035, fine(PIPE));
        k.box(0.2, 0.14, 0.1, -0.14, 0.52, s * 0.52, fine({ paint: DARK, skin: 'panel', scale: 4 }));
        k.box(0.03, 0.07, 0.07, -1.0, 0.7, s * 0.36, tiny({ paint: 0xff4a2a, skin: 'lamp', glow: true }));
      });
      // The scraper that keeps the drum clean, and its water tank.
      k.box(0.05, 0.2, 1.08, 0.23, 0.42, 0, { paint: DARK, skin: 'plain', turn: [0, 0, 0.3] });
      k.pipe(0.1, 0.1, 0.76, -0.5, 0.88, 0, fine({ paint: 'trim', skin: 'panel', scale: 3, turn: [0, PI / 2, 0] }), 10);
    },
    top: (k) => {
      smokeTubes(k, 0.14, 1.0, 0.36);
      roofGun(k, -0.24, 1.16, -0.16);
      k.box(0.16, 0.16, 0.6, -0.52, 0.98, 0, { paint: DARK, skin: 'grate', scale: 4 });
      roll(k, -0.52, 1.09, 0, 0.5);
      k.both((s) => k.box(0.32, 0.18, 0.05, -0.08, 0.96, s * 0.37, { paint: HAZARD, skin: 'hazard', scale: 2 }));
    },
  },
  rockfallLauncher: {
    base: (k) => {
      cabParts(k, 0.72, 0.46, 0.55, 0.6, 1.02);
      fenders(k, [0.68], 0.26, 0.22, 0.53);
      k.both((s) => {
        rail(k, -0.98, 0.26, 0.61, s * 0.52, 0.16, 5);
        k.box(0.36, 0.16, 0.14, 0.22, 0.44, s * 0.46, fine({ paint: DARK, skin: 'panel', scale: 4 }));
      });
      k.lump(0.17, -0.8, 0.74, 0.32, { paint: CONCRETE, skin: 'concrete' }, 0.9, 1);
      k.lump(0.14, -0.6, 0.72, -0.34, { paint: 0x8d8678, skin: 'concrete' }, 0.9, 2);
      roll(k, 0.36, 0.64, 0, 0.8);
    },
    top: (k) => {
      k.both((s) => {
        k.rod([-0.42, 0.74, s * 0.2], [-0.34, 1.04, s * 0.09], 0.028, fine(PIPE));
        k.tube(0.07, 0.07, 0.05, -0.2, 1.1, s * 0.3, fine({ paint: STEEL, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 10);
        k.box(1.2, 0.035, 0.02, 0.05, 1.27, s * 0.085, fine({ paint: HAZARD, skin: 'hazard', scale: 3, turn: [0, 0, 0.516], ...recoil }));
      });
      k.tube(0.12, 0.12, 0.34, -0.2, 0.86, 0, { paint: STEEL, skin: 'webbing', scale: 5, turn: [PI / 2, 0, 0] }, 10);
    },
  },
  concretePumper: {
    base: (k) => {
      cabParts(k, 0.74, 0.46, 0.5, 0.6, 1.02);
      fenders(k, [0.68], 0.26, 0.22, 0.53);
      k.both((s) => {
        k.rod([-0.9, 0.5, s * 0.34], [-0.86, 0.96, s * 0.24], 0.035, PIPE);
        k.rod([0.24, 0.5, s * 0.34], [0.24, 0.86, s * 0.22], 0.035, PIPE);
        k.box(0.34, 0.2, 0.12, 0.1, 0.42, s * 0.48, fine({ paint: 'trim', skin: 'panel', scale: 4 }));
      });
      // Fins round the drum, the chute behind, and its ladder.
      for (let i = 0; i < 6; i++) {
        const a = (i * PI) / 3;
        k.box(0.62, 0.035, 0.035, -0.1, 0.92 + Math.cos(a) * 0.4, Math.sin(a) * 0.4, fine({ paint: 'trim', skin: 'plain', turn: [a, 0, 0.2], rig: Kit.drill(0.92, 0.25) }));
      }
      k.block(0.34, 0.06, 0.24, 0.3, 0.2, 0, -1.08, 0.66, 0, { paint: STEEL, skin: 'plain', turn: [0, 0, 0.6] });
      k.both((s) => k.rod([-0.99, 0.4, 0.36 + s * 0.07], [-0.99, 1.0, 0.36 + s * 0.07], 0.012, fine(PIPE)));
      for (const y of [0.5, 0.64, 0.78, 0.92]) k.rod([-0.99, y, 0.29], [-0.99, y, 0.43], 0.01, tiny(PIPE));
    },
    top: (k) => {
      for (const [x, y] of [[0.34, 1.12], [-0.3, 1.62], [0.95, 1.38]] as const) k.tube(0.08, 0.08, 0.16, x, y, 0, { paint: STEEL, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }, 10);
      k.rod([-0.26, 1.7, 0.05], [0.92, 1.47, 0.05], 0.028, fine({ paint: BLACK, skin: 'webbing', scale: 6 }));
      k.rod([0.12, 1.2, 0.07], [0.3, 1.5, 0.05], 0.024, fine(PIPE));
      k.tube(0.05, 0.075, 0.1, 1.12, 1.06, 0, { paint: 'trim', skin: 'plain' }, 9);
    },
  },
  skyCrane: {
    base: (k) => {
      k.both((s) => {
        k.pipe(0.1, 0.1, 0.5, -0.1, 0.14, s * 0.27, { paint: 'trim', skin: 'panel', scale: 3 }, 10);
        k.pipe(0.145, 0.145, 0.05, 0.7, 0.42, s * 0.2, fine({ paint: DARK, skin: 'vent', scale: 5 }), 10);
        k.pipe(0.08, 0.1, 0.16, 0.1, 0.42, s * 0.22, fine({ paint: BLACK, skin: 'plain', turn: [0, PI, 0] }), 9);
        k.wheel(0.09, 0.07, 0.45, s * 0.48, -0.52);
        k.wheel(0.09, 0.07, -0.85, s * 0.48, -0.52);
        for (const x of [-0.6, -0.9]) k.rod([x, 0.12, s * 0.13], [x - 0.24, 0.32, s * 0.1], 0.014, fine(PIPE));
        k.box(0.03, 0.05, 0.05, -1.3, 0.56, s * 0.06, tiny({ paint: 0xff4a2a, skin: 'lamp', glow: true }));
      });
      k.tube(0.12, 0.12, 0.3, -0.2, -0.04, 0, { paint: STEEL, skin: 'webbing', scale: 5, turn: [PI / 2, 0, 0] }, 12);
      k.rod([-0.2, -0.1, 0], [-0.2, -0.55, 0], 0.012, fine({ paint: BLACK, skin: 'plain' }));
      k.ring(0.05, 0.014, -0.2, -0.6, 0, fine({ paint: HAZARD, skin: 'plain', turn: [PI / 2, 0, 0] }), 9);
      k.box(0.05, 0.05, 0.14, 1.27, -0.24, 0, fine({ paint: LIGHT, skin: 'lamp', glow: true }));
    },
  },
  tunnelBoringMachine: {
    base: (k) => {
      k.both((s) => {
        k.block(2.0, 0.12, 0.42, 1.9, 0.3, 0, -0.2, 0.58, s * 0.6, {});
        for (const x of [-0.9, -0.5, -0.1, 0.3]) k.box(0.34, 0.24, 0.05, x, 0.42, s * 0.77, { paint: 'trim', skin: 'hull', scale: 3 });
        k.rod([-0.9, 1.26, s * 0.42], [0.55, 1.26, s * 0.57], 0.035, fine(PIPE));
        k.rod([-0.6, 0.72, s * 0.78], [0.5, 0.74, s * 0.78], 0.028, fine({ paint: BLACK, skin: 'plain' }));
        k.box(0.12, 0.12, 0.05, 0.62, 1.42, s * 0.44, fine({ paint: LIGHT, skin: 'lamp', glow: true }));
      });
      rail(k, -0.5, 0.2, 1.68, 0.22, 0.16);
      rail(k, -0.5, 0.2, 1.68, -0.22, 0.16);
      for (const y of [0.55, 0.75, 0.95, 1.15]) k.box(0.03, 0.03, 0.28, -1.12, y, 0.2, tiny(PIPE));
      k.pipe(0.16, 0.16, 0.24, -1.12, 1.0, -0.16, { paint: DARK, skin: 'vent', scale: 4 }, 10);
      // Bolts round the front ring.
      for (let i = 0; i < 12; i++) k.pipe(0.028, 0.028, 0.04, 0.785, 0.86 + Math.cos(i * PI / 6) * 0.68, Math.sin(i * PI / 6) * 0.68, tiny(PIPE), 6);
    },
  },
  bulwark: {
    base: (k) => {
      tankParts(k, 1.85, 1.3);
      k.both((s) => k.tube(0.05, 0.05, 0.3, -0.78, 0.8, s * 0.34, { paint: BRASS, skin: 'plain' }, 8));
      k.both((s) => k.tube(0.065, 0.065, 0.06, -0.78, 0.97, s * 0.34, fine({ paint: BLACK, skin: 'plain' }), 8));
    },
    top: (k) => {
      smokeTubes(k, 0.24, 0.86, 0.44);
      roofGun(k, -0.24, 1.02, -0.2);
      k.block(0.4, 0.05, 0.5, 0.34, 0.42, 0, 0.14, 1.0, 0, { paint: 'trim', skin: 'hull', scale: 3 });
      k.pipe(0.105, 0.105, 0.2, 0.66, 0.82, 0, { paint: BRASS, skin: 'plain', ...recoil }, 12);
      k.box(0.12, 0.09, 0.09, 0.32, 1.0, 0.24, fine({ paint: BLACK, skin: 'plain' }));
      k.box(0.01, 0.05, 0.055, 0.385, 1.0, 0.24, tiny({ paint: GLASS, skin: 'glass', scale: 'fit' }));
      crate(k, -0.52, 0.98, 0.16, 0.18, 0.12, 0.2);
      roll(k, -0.52, 0.98, -0.14, 0.24, 0.055);
      k.both((s) => k.tube(0.08, 0.08, 0.03, -0.02, 0.8, s * 0.585, fine({ paint: BRASS, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 12));
    },
  },
  recoveryRig: {
    base: (k) => {
      cabParts(k, 0.6, 0.58, 0.56, 0.56, 0.94);
      k.both((s) => {
        k.rod([0.78, 0.4, s * 0.4], [1.02, 0.3, s * 0.42], 0.05, PIPE);
        k.box(1.4, 0.05, 0.4, -0.05, 0.53, s * 0.52, {});
        k.rod([-0.12, 0.92, s * 0.1], [-0.92, 1.52, s * 0.05], 0.022, fine({ paint: 'trim', skin: 'plain' }));
        k.box(0.03, 0.05, 0.07, -0.95, 0.6, s * 0.46, tiny({ paint: 0xff4a2a, skin: 'lamp', glow: true }));
      });
      k.tube(0.1, 0.1, 0.26, -0.28, 0.82, 0, { paint: STEEL, skin: 'webbing', scale: 5, turn: [PI / 2, 0, 0] }, 10);
      k.wheel(0.18, 0.12, -0.72, -0.32, 0.88);
      can(k, 0.02, 0.76, -0.4);
      can(k, -0.13, 0.76, -0.4, 0x8a3a2a);
      k.box(0.03, 0.05, 1.2, 1.12, 0.1, 0, fine({ paint: HAZARD, skin: 'hazard', scale: 2 }));
      k.ring(0.04, 0.012, -0.97, 0.86, 0, fine({ paint: BRASS, skin: 'plain', turn: [PI / 2, 0, 0] }), 9);
    },
  },
  gyrocopter: {
    base: (k) => {
      k.both((s) => {
        k.rod([0.52, 0.18, s * 0.17], [0.74, -0.02, s * 0.12], 0.014, fine({ paint: BRASS, skin: 'plain' }));
        k.box(0.18, 0.1, 0.02, 0.05, 0.08, s * 0.245, fine({ paint: DARK, skin: 'vent', scale: 6 }));
        for (const z of [0.42, 0.54]) k.pipe(0.034, 0.034, 0.4, 0.22, -0.13, s * z, fine({ paint: 0xb0402c, skin: 'plain' }), 7);
        k.pipe(0.018, 0.018, 0.34, 0.62, -0.14, s * 0.1, fine({ paint: BLACK, skin: 'plain' }), 6);
        k.tube(0.03, 0.03, 0.02, 0.1, 0.0, s * 0.255, tiny({ paint: BRASS, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 8);
        k.box(0.03, 0.03, 0.03, 0.1, 0.0, s * 0.74, tiny({ paint: s > 0 ? 0x5dff7a : 0xff4a2a, skin: 'lamp', glow: true }));
        k.rod([-0.3, 0.3, s * 0.1], [-0.5, 0.3, s * 0.16], 0.024, fine({ paint: STEEL, skin: 'plain' }));
      });
      for (const y of [-0.1, 0.1]) k.pipe(0.105, 0.105, 0.03, -0.6 - y, 0.1, 0, fine({ paint: BRASS, skin: 'plain' }), 9);
      k.rod([0.1, 0.2, 0], [0.1, 0.62, 0], 0.03, fine(PIPE));
      k.rod([-0.95, 0.14, 0], [-1.2, 0.54, 0], 0.012, tiny(PIPE));
    },
  },
  inductionHauler: {
    base: (k) => {
      cabParts(k, 0.68, 0.5, 0.52, 0.6, 1.04);
      fenders(k, [0.6], 0.29, 0.24, 0.54);
      k.both((s) => {
        for (const x of [-0.85, -0.34, 0.16]) k.box(0.07, 0.48, 0.05, x, 0.86, s * 0.6, { paint: 'trim', skin: 'plain' });
        k.box(0.36, 0.2, 0.14, 0.27, 0.46, s * 0.46, fine({ paint: 'trim', skin: 'hull', scale: 4 }));
        for (const x of [-0.6, -0.1]) k.tube(0.035, 0.02, 0.1, x, 1.18, s * 0.6, fine({ paint: 0x8a4b36, skin: 'plain' }), 7);
      });
      for (const [n, [x, z, r]] of ([[-0.7, 0.24, 0.16], [-0.3, -0.26, 0.19], [0.0, 0.24, 0.14], [-0.68, -0.28, 0.13]] as const).entries()) k.lump(r, x, 1.1, z, { paint: n % 2 ? COPPER : RUST, skin: 'scrap', scale: 2 }, 0.65, n + 9);
      k.rod([0.5, 1.5, 0], [1.2, 1.18, 0], 0.014, fine({ paint: BLACK, skin: 'plain' }));
      for (const r of [0.25, 0.19]) k.ring(r, 0.022, 1.22, 0.67, 0, fine({ paint: COPPER, skin: 'plain' }), 16);
      k.tube(0.07, 0.07, 0.12, 0.5, 1.42, 0, fine({ paint: STEEL, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 10);
    },
  },
  arcRover: {
    base: (k) => {
      k.both((s) => {
        k.box(0.03, 0.05, 0.05, -0.7, 0.52, s * 0.28, fine({ paint: 0xff4a2a, skin: 'lamp', glow: true }));
        for (const x of [-0.52, 0.52]) {
          k.rod([x, 0.28, s * 0.28], [x - 0.08, 0.62, s * 0.3], 0.04, fine({ paint: COPPER, skin: 'ribs', scale: 8 }));
          k.box(0.04, 0.16, 0.28, x + 0.265, 0.54, s * 0.46, fine({ paint: 'trim', turn: [0, 0, 0.4] }));
        }
        k.box(0.5, 0.1, 0.06, 0, 0.36, s * 0.39, { paint: DARK, skin: 'hull', scale: 4 });
      });
      k.rod([-0.05, 0.92, -0.26], [-0.05, 0.92, 0.26], 0.028, { paint: DARK, skin: 'plain' });
      for (const z of [-0.18, -0.06, 0.06, 0.18]) k.box(0.05, 0.06, 0.08, -0.02, 0.97, z, tiny({ paint: LIGHT, skin: 'lamp', glow: true }));
      k.box(0.32, 0.14, 0.44, -0.52, 0.66, 0, { paint: 'trim', skin: 'panel', scale: 4 });
      k.wheel(0.16, 0.1, -0.74, 0, 0.72);
      k.rod([-0.6, 0.72, 0.28], [-0.7, 1.35, 0.3], 0.01, fine({ paint: BLACK, skin: 'plain' }));
    },
    top: (k) => {
      for (const x of [-0.12, 0.0]) k.tube(0.05, 0.05, 0.02, x - 0.24, 1.05, 0.0, fine({ paint: 0x7fdcff, skin: 'lamp', glow: true }), 8);
      k.box(0.05, 0.24, 0.34, 0.0, 0.92, 0, { paint: 'trim', skin: 'hull', scale: 4 });
    },
  },
  stormcoilTank: {
    base: (k) => tankParts(k, 1.85, 1.28),
    top: (k) => {
      k.both((s) => {
        // Insulators under the coils, cables to the storm coil, a cage round it.
        for (const x of [0.16, 0.62]) k.tube(0.045, 0.03, 0.09, x, 0.78, s * 0.2, fine({ paint: 0x8a4b36, skin: 'plain' }), 8);
        k.rod([0.0, 0.92, s * 0.2], [-0.32, 1.0, s * 0.08], 0.022, fine({ paint: BLACK, skin: 'plain' }));
        k.both((t) => k.rod([-0.4 + t * 0.2, 0.92, s * 0.2], [-0.4 + t * 0.14, 1.36, s * 0.14], 0.014, fine(PIPE)));
        k.pipe(0.11, 0.11, 0.04, 0.9, 0.88, s * 0.2, fine({ paint: 'trim', skin: 'plain', ...recoil }), 10);
      });
      k.ring(0.2, 0.014, -0.4, 1.36, 0, fine(PIPE), 14);
      smokeTubes(k, 0.2, 0.84, 0.42);
      k.box(0.18, 0.18, 0.62, -0.62, 0.84, 0, { paint: 'trim', skin: 'vent', scale: 3 });
    },
  },
  empVan: {
    base: (k) => {
      cabParts(k, 0.62, 0.42, 0.52, 0.62, 0.98);
      fenders(k, [0.56], 0.26, 0.22, 0.48);
      k.both((s) => {
        rail(k, -0.78, 0.2, 1.04, s * 0.4, 0.1, 4);
        k.box(0.34, 0.34, 0.02, 0.0, 0.76, s * 0.488, fine({ shade: 0.92 }));
        k.box(0.02, 0.05, 0.03, 0.13, 0.74, s * 0.505, tiny(PIPE));
        for (const x of [-0.66, 0.08]) k.tube(0.035, 0.022, 0.12, x, 1.1, s * 0.28, fine({ paint: 0x8a4b36, skin: 'plain' }), 8);
        k.box(0.02, 0.44, 0.38, -0.825, 0.74, s * 0.21, fine({ shade: 0.9 }));
      });
      k.box(0.24, 0.12, 0.4, 0.1, 1.09, 0, fine({ paint: DARK, skin: 'vent', scale: 5 }));
      k.box(0.05, 0.08, 0.96, -0.88, 0.42, 0, { paint: HAZARD, skin: 'hazard', scale: 2 });
    },
  },
  staticDrone: {
    base: (k) => {
      for (const sx of [1, -1]) {
        for (const sz of [1, -1]) {
          k.ring(0.34, 0.022, sx * 0.53, 0.12, sz * 0.53, { paint: 'trim', skin: 'plain' }, 18);
          k.rod([sx * 0.53 - 0.34, 0.12, sz * 0.53], [sx * 0.53 + 0.34, 0.12, sz * 0.53], 0.01, tiny(PIPE));
          k.box(0.05, 0.03, 0.05, sx * 0.53, -0.02, sz * 0.53, fine({ paint: sx > 0 ? 0x5dff7a : 0xff4a2a, skin: 'lamp', glow: true }));
        }
      }
      for (const r of [0.33, 0.37]) k.ring(r, 0.016, 0, -0.06 - (r - 0.33) * 1.5, 0, fine({ paint: COPPER, skin: 'plain' }), 18);
      k.both((s) => k.rod([0, -0.12, s * 0.2], [0, -0.3, s * 0.3], 0.018, fine(PIPE)));
      k.both((s) => k.pipe(0.018, 0.018, 0.42, 0.02, -0.3, s * 0.3, fine(PIPE), 6));
      k.rod([-0.12, 0.18, 0], [-0.16, 0.42, 0], 0.01, tiny({ paint: BLACK, skin: 'plain' }));
    },
  },
  railgunCarriage: {
    base: (k) => {
      cabParts(k, 0.82, 0.62, 0.42, 0.42, 0.7);
      k.both((s) => {
        for (const x of [-0.95, -0.55, -0.15, 0.25, 0.65]) k.box(0.34, 0.22, 0.04, x, 0.5, s * 0.78, { paint: 'trim', skin: 'hull', scale: 3 });
        rail(k, -1.05, 0.45, 0.67, s * 0.64, 0.14, 5);
        k.box(0.05, 0.12, 0.34, 1.12, 0.48, s * 0.56, fine({ paint: DARK, skin: 'plain', turn: [0, 0, 0.3] }));
      });
      for (const z of [-0.3, -0.1, 0.1, 0.3]) k.tube(0.05, 0.03, 0.16, -0.95, 0.94, z, { paint: 0x8a4b36, skin: 'plain' }, 8);
    },
    top: (k) => {
      for (let i = 0; i < 9; i++) k.box(0.05, 0.19, 0.31, 0.18 + i * 0.17, 1.235, 0, fine({ paint: COPPER, skin: 'plain', ...recoil }));
      k.both((s) => {
        k.rod([-0.2, 1.36, s * 0.17], [0.3, 1.32, s * 0.2], 0.026, fine({ paint: BLACK, skin: 'plain' }));
        k.block(0.5, 0.3, 0.05, 0.36, 0.05, 0, -0.45, 1.05, s * 0.33, { paint: 'trim', skin: 'hull', scale: 3 });
        k.rod([0.0, 0.88, s * 0.2], [0.5, 1.12, s * 0.16], 0.04, PIPE);
      });
      k.box(0.18, 0.12, 0.12, -0.12, 1.34, 0.38, fine({ paint: BLACK, skin: 'plain' }));
      k.box(0.01, 0.07, 0.08, -0.025, 1.34, 0.38, tiny({ paint: 0xff5a3a, skin: 'lamp', glow: true }));
      k.box(0.06, 0.34, 0.46, -0.93, 1.04, 0, fine({ paint: DARK, skin: 'vent', scale: 4 }));
    },
  },
  slurryTanker: {
    base: (k) => {
      cabParts(k, 0.74, 0.46, 0.5, 0.6, 1.02);
      fenders(k, [0.66], 0.27, 0.24, 0.54);
      k.both((s) => {
        rail(k, -0.7, 0.05, 1.28, s * 0.18, 0.12, 4);
        k.box(0.32, 0.18, 0.12, 0.16, 0.44, s * 0.46, fine({ paint: 'trim', skin: 'panel', scale: 4 }));
        k.rod([-0.86, 0.62, s * 0.42], [-0.86, 1.28, s * 0.16], 0.014, fine(PIPE));
      });
      k.box(0.8, 0.02, 0.32, -0.34, 1.34, 0, fine({ paint: STEEL, skin: 'grate', scale: 5 }));
      k.ring(0.09, 0.014, -0.34, 1.47, 0, fine({ paint: 0xc8402c, skin: 'plain' }), 10);
      k.pipe(0.1, 0.1, 0.03, -0.99, 0.92, 0.1, fine({ paint: 0xf4f0e2, skin: 'plain' }), 10);
      k.box(0.02, 0.26, 0.26, -0.985, 0.98, -0.16, fine({ paint: HAZARD, skin: 'plain', turn: [PI / 4, 0, 0] }));
      // A window that shows how full it is.
      k.both((s) => k.box(0.6, 0.07, 0.03, -0.34, 0.9, s * 0.42, { paint: 0xb6f23a, skin: 'lamp', glow: true, shade: 0.8 }));
      k.tube(0.08, 0.08, 0.12, 0.9, 1.34, 0.36, fine({ paint: STEEL, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 10);
    },
  },
  fumeCarrier: {
    base: (k) => {
      fenders(k, [-0.66, 0, 0.62], 0.25, 0.22, 0.5);
      k.both((s) => {
        for (const x of [-0.72, -0.28, 0.16]) k.pipe(0.232, 0.232, 0.045, x, 1.0, s * 0.25, { paint: STEEL, skin: 'plain' }, 12);
        k.tube(0.04, 0.04, 0.1, -0.05, 1.24, s * 0.25, fine(PIPE), 8);
        k.ring(0.06, 0.011, -0.05, 1.3, s * 0.25, fine({ paint: 0xc8402c, skin: 'plain' }), 10);
        k.rod([0.28, 1.0, s * 0.25], [0.44, 0.84, s * 0.2], 0.035, { paint: BLACK, skin: 'plain' });
        k.ring(0.09, 0.02, -1.06, 0.62, s * 0.26, fine({ paint: 0xb6f23a, skin: 'lamp', glow: true, turn: [0, 0, PI / 2] }), 10);
        k.box(0.02, 0.17, 0.17, -0.42, 0.62, s * 0.475, fine({ paint: HAZARD, skin: 'plain', turn: [0, 0, PI / 4] }));
      });
      k.box(0.09, 0.1, 0.94, 0.97, 0.44, 0, { paint: DARK, skin: 'hull', scale: 3 });
      k.tube(0.1, 0.1, 0.05, 0.42, 0.86, 0.22, fine({ paint: DARK, skin: 'hub', scale: 'fit' }), 10);
      k.rod([-0.86, 0.82, 0.38], [-0.96, 1.5, 0.4], 0.01, fine({ paint: BLACK, skin: 'plain' }));
    },
  },
  corroder: {
    base: (k) => tankParts(k, 1.85, 1.28),
    top: (k) => {
      for (const a of [0.3, 1.2, 2.1, 3.0]) k.rod([-0.42 + Math.cos(a) * 0.25, 0.98 + Math.sin(a) * 0.25, -0.28], [-0.42 + Math.cos(a) * 0.25, 0.98 + Math.sin(a) * 0.25, 0.28], 0.013, fine(PIPE));
      k.both((s) => k.tube(0.07, 0.07, 0.04, -0.42, 0.98, s * 0.36, fine({ paint: STEEL, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 10));
      smokeTubes(k, 0.26, 0.84, 0.36);
      k.pipe(0.135, 0.135, 0.07, 0.6, 0.84, 0, { paint: 'trim', skin: 'plain', ...recoil }, 10);
      k.pipe(0.1, 0.1, 0.06, 0.86, 0.84, 0, fine({ paint: 'trim', skin: 'plain', ...recoil }), 10);
      k.pipe(0.075, 0.075, 0.01, 1.25, 0.84, 0, { paint: 0xb6f23a, skin: 'lamp', glow: true, ...recoil }, 9);
      roofGun(k, 0.02, 0.98, -0.2);
      k.box(0.02, 0.18, 0.18, 0.36, 0.86, 0.29, fine({ paint: HAZARD, skin: 'plain', turn: [PI / 4, 0, 0] }));
    },
  },
  canisterMortarTruck: {
    base: (k) => {
      cabParts(k, 0.68, 0.46, 0.52, 0.6, 1.0);
      fenders(k, [0.62], 0.26, 0.22, 0.52);
      k.both((s) => {
        rail(k, -0.88, 0.2, 0.62, s * 0.51, 0.16, 5);
        for (const x of [-0.74, -0.56]) k.tube(0.05, 0.02, 0.08, x, 0.9, s * 0.38, fine({ paint: 'trim', skin: 'plain' }), 7);
        k.box(0.1, 0.36, 0.1, -0.94, 0.3, s * 0.42, { paint: STEEL, skin: 'plain' });
        k.box(0.2, 0.04, 0.2, -0.94, 0.1, s * 0.42, { paint: DARK, skin: 'plain' });
        k.box(0.32, 0.17, 0.12, 0.2, 0.44, s * 0.46, fine({ paint: 'trim', skin: 'panel', scale: 4 }));
      });
      crate(k, 0.16, 0.7, 0.3, 0.2, 0.16, 0.26, 0x57604a);
    },
    top: (k) => {
      for (const z of [-0.11, 0.11]) {
        for (const t of [0.12, 0.42]) k.pipe(0.112, 0.112, 0.045, -0.12 + t * 0.8, 1.04 + t * 0.62, z, fine({ paint: STEEL, skin: 'plain', turn: [0, 0, 0.65], ...recoil }), 9);
        k.pipe(0.07, 0.07, 0.012, 0.462, 1.49, z, fine({ paint: 0xb6f23a, skin: 'lamp', glow: true, turn: [0, 0, 0.65], ...recoil }), 9);
      }
      k.both((s) => {
        k.tube(0.08, 0.08, 0.05, -0.24, 0.98, s * 0.3, fine({ paint: STEEL, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 10);
        k.rod([0.02, 0.76, s * 0.18], [0.14, 1.14, s * 0.16], 0.026, PIPE);
      });
    },
  },
  cropDuster: {
    base: (k) => {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * PI * 2;
        k.box(0.12, 0.08, 0.07, 0.78, Math.cos(a) * 0.17, Math.sin(a) * 0.17, { paint: DARK, skin: 'vent', scale: 8, turn: [a, 0, 0] });
      }
      k.pipe(0.215, 0.215, 0.05, 0.66, 0, 0, { paint: 'trim', skin: 'plain' }, 12);
      k.both((s) => {
        k.rod([0.62, -0.12, s * 0.16], [0.26, -0.18, s * 0.2], 0.026, fine(PIPE));
        k.rod([0.14, -0.14, s * 0.4], [0.44, 0.4, s * 0.8], 0.008, tiny({ paint: BLACK, skin: 'plain' }));
        k.rod([0.44, -0.14, s * 0.4], [0.14, 0.4, s * 0.8], 0.008, tiny({ paint: BLACK, skin: 'plain' }));
        for (const z of [0.3, 0.55, 0.8, 1.05]) k.tube(0.02, 0.03, 0.05, 0.02, -0.3, s * z, fine({ paint: 'trim', skin: 'plain' }), 6);
        k.box(0.03, 0.03, 0.05, 0.34, 0.42, s * 1.2, tiny({ paint: s > 0 ? 0x5dff7a : 0xff4a2a, skin: 'lamp', glow: true }));
        k.box(0.1, 0.02, 0.6, 0.12, 0.45, s * 0.55, fine({ shade: 0.85 }));
      });
      k.ball(0.07, 0.0, 0.3, 0, fine({ paint: 0x5a3c26, skin: 'leather' }), 1.1, 8);
      k.wheel(0.05, 0.04, -0.86, 0, -0.14);
    },
  },
};
