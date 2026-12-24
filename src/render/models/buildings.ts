import { LatheGeometry, Vector2 } from 'three';
import { BLACK, BRASS, CONCRETE, COPPER, DARK, GLASS, HAZARD, Kit, LIGHT, RUST, STEEL, type Look } from '../kit';

/**
 * The look of every building, by its id in the catalog. They stand with their middle at
 * (0, 0) and their fronts toward the player (+z). `top` is a defense's gun, which turns to its
 * target and points along +x. 'body' is the faction's colour and 'trim' the player's, so every
 * building shows plenty of both from above. All shapes are this game's own.
 */
export interface BuildingModel {
  base: (k: Kit) => void;
  top?: (k: Kit) => void;
  /** Where smoke or steam rises while it works: x, y, z, how wide, and how dark (0..1). */
  smoke?: readonly (readonly [number, number, number, number, number])[];
  /** Walls: what joins the post to the next one, from the middle to the edge along +x. */
  arm?: (k: Kit) => void;
}

const PI = Math.PI;
const SPARK = 0x7fdcff;
const ACID = 0xb6f23a;
const WARM = 0xffc873;
const CREAM = 0xcdc4ae;
const SLATE = 0x6c7680;
const recoil = { rig: Kit.recoil };

const trim: Look = { paint: 'trim', skin: 'panel' };
const steel: Look = { paint: STEEL, skin: 'panel' };
const dark: Look = { paint: DARK, skin: 'panel' };
const concrete: Look = { paint: CONCRETE, skin: 'concrete' };

const steelPlain: Look = { paint: STEEL, skin: 'plain' };
const fine = (look: Look): Look => ({ ...look, fine: true });
const tiny = (look: Look): Look => ({ ...look, tiny: true });

/** The slab a building stands on. */
function slab(k: Kit, w: number, d: number, look: Look = concrete): void {
  const [hw, hd] = [w / 2 - 0.06, d / 2 - 0.06];
  k.block(w - 0.06, 0.08, d - 0.06, w - 0.1, d - 0.1, 0, 0, 0.0, 0, { ...look, shade: 0.72 });
  k.box(w - 0.12, 0.12, d - 0.12, 0, 0.06, 0, look);
  // A kerb round the edge, joints between the plates, drains and painted corners.
  k.both((s) => {
    k.box(w - 0.12, 0.045, 0.09, 0, 0.135, s * (hd - 0.045), fine({ ...look, shade: 1.12 }));
    k.box(0.09, 0.045, d - 0.12, s * (hw - 0.045), 0.135, 0, fine({ ...look, shade: 1.12 }));
    k.both((t) => k.box(0.26, 0.05, 0.095, s * (hw - 0.13), 0.137, t * (hd - 0.045), tiny({ paint: HAZARD, skin: 'hazard', scale: 3 })));
    k.box(0.34, 0.012, 0.11, s * hw * 0.42, 0.122, hd - 0.2, tiny({ paint: DARK, skin: 'grate', scale: 6 }));
  });
  for (let x = 1; x < w; x++) k.box(0.018, 0.008, d - 0.3, x - w / 2, 0.122, 0, tiny({ paint: DARK, skin: 'plain' }));
  for (let z = 1; z < d; z++) k.box(w - 0.3, 0.008, 0.018, 0, 0.122, z - d / 2, tiny({ paint: DARK, skin: 'plain' }));
}

/** A roller door in the front wall at z. */
function door(k: Kit, x: number, z: number, w: number, h: number, frame: Look = { paint: HAZARD, skin: 'hazard', scale: 1.5 }): void {
  k.both((s) => k.box(0.09, h + 0.06, 0.1, x + s * (w / 2 + 0.045), h / 2 + 0.12, z + 0.015, frame));
  k.box(w + 0.18, 0.1, 0.12, x, h + 0.15, z + 0.02, frame);
  k.box(w, h, 0.06, x, h / 2 + 0.1, z + 0.01, { paint: SLATE, skin: 'vent', scale: 0.9 });
  // The drum it rolls onto, a lamp over it, posts to keep trucks off, and a ramp.
  k.box(w + 0.1, 0.13, 0.15, x, h + 0.26, z + 0.04, fine(dark));
  k.box(0.16, 0.05, 0.08, x, h + 0.24, z + 0.14, fine({ paint: LIGHT, skin: 'lamp', glow: true }));
  k.both((s) => {
    k.tube(0.04, 0.04, 0.26, x + s * (w / 2 + 0.09), 0.24, z + 0.2, fine({ paint: HAZARD, skin: 'hazard', scale: 6 }), 8);
    k.box(0.05, 0.07, 0.03, x + s * w * 0.3, 0.2, z + 0.05, tiny(steelPlain));
  });
  k.block(w, 0.03, 0.24, w * 0.96, 0.08, 0, x, 0.13, z + 0.16, fine({ paint: DARK, skin: 'grate', scale: 4 }));
}

/** A band of windows, lit from inside, in the front wall. */
function windows(k: Kit, x: number, y: number, z: number, w: number, h = 0.22, lit = false): void {
  const n = Math.max(1, Math.round(w / 0.32));
  k.box(w, h, 0.03, x, y, z, lit ? { paint: WARM, skin: 'lamp', glow: true, shade: 0.62 } : { paint: GLASS, skin: 'glass', scale: 0.8 });
  for (let q = 0; q <= n; q++) k.box(0.03, h + 0.03, 0.065, x - w / 2 + (q * w) / n, y, z, fine({ paint: DARK, skin: 'plain' }));
  k.box(w, 0.018, 0.05, x, y + h * 0.18, z, tiny({ paint: DARK, skin: 'plain' }));
  // Sill and lintel stand out of the wall; some blinds are down.
  k.box(w + 0.1, 0.035, 0.11, x, y - h / 2 - 0.015, z + 0.02, fine({ paint: CREAM, skin: 'plain', shade: 0.9 }));
  k.box(w + 0.1, 0.03, 0.08, x, y + h / 2 + 0.015, z + 0.01, fine({ paint: DARK, skin: 'plain' }));
  for (let q = 0; q < n; q++) if ((q * 7 + Math.round(w * 10)) % 3 === 0) k.box(w / n - 0.04, h * 0.45, 0.04, x - w / 2 + ((q + 0.5) * w) / n, y + h * 0.26, z, tiny({ paint: CREAM, skin: 'vent', scale: 6 }));
}

/** Walls and a flat roof with a low edge. */
function hall(k: Kit, w: number, h: number, d: number, x: number, z: number, walls: Look = {}, roof: Look = trim): void {
  const low = h < 0.45;
  k.box(w, h, d, x, h / 2, z, walls);
  k.box(w + 0.07, 0.16, d + 0.07, x, 0.16, z, { ...concrete, shade: 0.75 });
  // The roof lies inside a parapet with a coping.
  k.box(w - 0.08, 0.06, d - 0.08, x, h + 0.02, z, roof);
  k.both((s) => {
    k.box(w + 0.1, 0.15, 0.09, x, h + 0.035, z + s * (d / 2 + 0.005), { paint: DARK, skin: 'plain' });
    k.box(0.09, 0.15, d + 0.1, x + s * (w / 2 + 0.005), h + 0.035, z, { paint: DARK, skin: 'plain' });
    k.box(w + 0.13, 0.025, 0.12, x, h + 0.12, z + s * (d / 2 + 0.005), fine({ ...roof, skin: 'plain', shade: 1.1 }));
    k.box(0.12, 0.025, d + 0.13, x + s * (w / 2 + 0.005), h + 0.12, z, fine({ ...roof, skin: 'plain', shade: 1.1 }));
    if (low) return;
    // Posts at the corners, a rain pipe, a wall lamp and a meter box.
    k.both((t) => k.box(0.075, h - 0.02, 0.075, x + s * (w / 2 - 0.02), h / 2, z + t * (d / 2 - 0.02), fine({ ...walls, skin: 'plain', shade: 0.8 })));
    k.rod([x + s * (w / 2 + 0.04), 0.12, z + d * 0.3], [x + s * (w / 2 + 0.04), h + 0.02, z + d * 0.3], 0.024, fine(steelPlain));
    k.box(0.05, 0.06, 0.08, x + s * (w / 2 + 0.03), Math.min(h - 0.12, 0.85), z - d * 0.1, tiny({ paint: LIGHT, skin: 'lamp', glow: true }));
    k.box(0.06, 0.18, 0.14, x + s * (w / 2 + 0.03), 0.42, z + d * 0.12, tiny(steel));
  });
  if (w * d > 0.9) roofParts(k, x, h + 0.05, z, w - 0.2, d - 0.2);
}

/** What stands about on a flat roof: a hatch, a duct, a skylight, an aerial, cable trays. Which and where follows from its size. */
function roofParts(k: Kit, x: number, y: number, z: number, w: number, d: number): void {
  const n = Math.round(w * 13 + d * 29 + x * 7 + z * 3 + 99);
  const [sx, sz] = [n % 2 ? 1 : -1, n % 3 ? 1 : -1];
  k.box(0.2, 0.05, 0.2, x + sx * w * 0.34, y + 0.025, z - sz * d * 0.34, fine(steel));
  k.box(0.1, 0.015, 0.02, x + sx * w * 0.34, y + 0.06, z - sz * d * 0.34, tiny({ paint: BLACK, skin: 'plain' }));
  if (w * d > 1.6) {
    k.box(0.3, 0.05, 0.42, x - sx * w * 0.32, y + 0.03, z + sz * d * 0.18, fine({ paint: DARK, skin: 'plain' }));
    k.block(0.26, 0.05, 0.38, 0.05, 0.3, 0, x - sx * w * 0.32, y + 0.08, z + sz * d * 0.18, fine({ paint: GLASS, skin: 'glass', scale: 'fit' }));
  }
  k.pipe(0.045, 0.045, w * 0.5, x, y + 0.08, z - sz * d * 0.42, fine({ paint: STEEL, skin: 'ribs', scale: 6 }), 8);
  k.both((s) => k.box(0.04, 0.07, 0.12, x + s * w * 0.18, y + 0.03, z - sz * d * 0.42, tiny(dark)));
  k.rod([x + sx * w * 0.44, y, z + sz * d * 0.44], [x + sx * w * 0.44, y + 0.55, z + sz * d * 0.44], 0.01, fine({ paint: BLACK, skin: 'plain' }));
  k.box(0.13, 0.012, 0.012, x + sx * w * 0.44, y + 0.44, z + sz * d * 0.44, tiny({ paint: BLACK, skin: 'plain' }));
  for (const q of [0.15, 0.3]) k.tube(0.03, 0.03, 0.12, x + sx * w * q, y + 0.06, z + sz * d * 0.4, tiny(steelPlain), 7);
}

/** Walls under a pitched roof, its ridge along x. */
function shed(k: Kit, w: number, h: number, d: number, x: number, z: number, rise: number, walls: Look = {}, roof: Look = { paint: 'trim', skin: 'ribs' }): void {
  k.box(w, h, d, x, h / 2, z, walls);
  k.box(w + 0.07, 0.16, d + 0.07, x, 0.16, z, { ...concrete, shade: 0.75 });
  k.block(w + 0.16, rise, d + 0.2, w + 0.16, 0.08, 0, x, h + rise / 2, z, roof);
  k.box(w + 0.2, 0.06, 0.12, x, h + rise, z, { paint: DARK, skin: 'plain' });
  const lean = Math.atan2(rise, d / 2 + 0.06);
  const up = Math.hypot(rise, d / 2 + 0.06);
  k.both((s) => {
    // Gutters with rain pipes, bargeboards on the gables, and strips of skylight.
    k.rod([x - w / 2 - 0.08, h - 0.01, z + s * (d / 2 + 0.11)], [x + w / 2 + 0.08, h - 0.01, z + s * (d / 2 + 0.11)], 0.032, fine(steelPlain));
    k.both((t) => {
      k.rod([x + t * (w / 2 - 0.06), 0.12, z + s * (d / 2 + 0.05)], [x + t * (w / 2 - 0.06), h, z + s * (d / 2 + 0.09)], 0.022, fine(steelPlain));
      k.box(0.05, 0.08, up, x + t * (w / 2 + 0.07), h + rise / 2, z + s * (d / 4 + 0.03), fine({ paint: DARK, skin: 'plain', turn: [s * lean, 0, 0] }));
      k.box(0.075, h, 0.075, x + t * (w / 2 - 0.02), h / 2, z + s * (d / 2 - 0.02), fine({ ...walls, skin: 'plain', shade: 0.8 }));
    });
    for (const q of w > 1.8 ? [-0.3, 0.05, 0.38] : [0.0]) k.box(0.22, 0.03, up * 0.5, x + q * w, h + rise * 0.52 + 0.02, z + s * (d / 4 + 0.05), fine({ paint: GLASS, skin: 'glass', scale: 'fit', turn: [s * lean, 0, 0] }));
    k.box(0.04, 0.16, 0.22, x + s * (w / 2 + 0.02), h + rise * 0.3, z, fine({ paint: DARK, skin: 'vent', scale: 5 }));
  });
  for (const q of w > 1.8 ? [-0.22, 0.22] : [0]) {
    k.tube(0.075, 0.065, 0.14, x + q * w, h + rise + 0.08, z, fine(steelPlain), 9);
    k.tube(0.1, 0.03, 0.07, x + q * w, h + rise + 0.18, z, fine(dark), 9);
  }
}

/** A factory roof: teeth with glass on their left sides. */
function sawtooth(k: Kit, w: number, d: number, x: number, y: number, z: number, teeth: number, roof: Look = { paint: 'trim', skin: 'ribs' }): void {
  const seg = w / teeth;
  for (let n = 0; n < teeth; n++) {
    const cx = x - w / 2 + seg * (n + 0.5);
    k.block(seg, 0.42, d, 0.08, d, -seg / 2 + 0.06, cx, y + 0.21, z, roof);
    k.box(0.03, 0.28, d - 0.2, cx - seg / 2 + 0.01, y + 0.21, z, { paint: WARM, skin: 'glass', scale: 0.8 });
    k.box(0.07, 0.05, d + 0.06, cx - seg / 2 + 0.05, y + 0.42, z, fine({ paint: DARK, skin: 'plain' }));
    k.box(0.06, 0.05, d + 0.04, cx + seg / 2 - 0.03, y + 0.03, z, tiny(steelPlain));
    for (let q = 1; q < 5; q++) k.box(0.045, 0.3, 0.025, cx - seg / 2 + 0.005, y + 0.21, z - d / 2 + (q * d) / 5, fine({ paint: DARK, skin: 'plain' }));
    if (n % 2 === 0) k.tube(0.07, 0.07, 0.12, cx + seg * 0.1, y + 0.3, z + d * 0.25, fine(steelPlain), 8);
  }
}

function chimney(k: Kit, x: number, z: number, r: number, h: number, look: Look = { paint: 0x9a9186, skin: 'brick', scale: 1.4 }): void {
  k.tube(r * 1.25, r, h, x, h / 2, z, look, 14);
  k.box(r * 3, 0.28, r * 3, x, 0.18, z, { ...concrete, shade: 0.8 });
  k.tube(r * 1.12, r * 1.12, h * 0.1, x, h * 0.86, z, { paint: 'trim', skin: 'plain' }, 14);
  k.tube(r * 1.16, r * 1.16, 0.08, x, h, z, { paint: DARK, skin: 'plain' }, 14);
  k.tube(r * 0.8, r * 0.8, 0.04, x, h + 0.04, z, { paint: BLACK, skin: 'plain' }, 10);
  // Iron bands, rungs up the front, and a red lamp for aircraft.
  for (const t of [0.3, 0.5, 0.7]) k.tube(r * (1.27 - 0.25 * t), r * (1.27 - 0.25 * t), 0.035, x, h * t, z, fine({ paint: DARK, skin: 'plain' }), 14);
  for (let q = 0; q < h * 5; q++) k.box(0.1, 0.014, 0.05, x, 0.35 + q * 0.2, z + r * (1.25 - 0.25 * Math.min(1, (0.35 + q * 0.2) / h)) + 0.02, tiny(steelPlain));
  k.box(0.05, 0.06, 0.05, x + r * 1.15, h + 0.06, z, fine({ paint: 0xff4a2a, skin: 'lamp', glow: true }));
}

/** An upright tank with bands and a domed top. */
function silo(k: Kit, x: number, z: number, r: number, h: number, look: Look = { skin: 'panel' }, band: Look = { paint: 'trim', skin: 'plain' }): void {
  k.tube(r, r, h, x, h / 2, z, look, 16);
  k.tube(r * 1.1, r * 1.1, 0.14, x, 0.16, z, { ...concrete, shade: 0.8 }, 16);
  k.dome(r, x, h, z, look, 0.45, 16);
  for (const at of [0.3, 0.82]) k.tube(r * 1.04, r * 1.04, 0.09, x, h * at, z, band, 16);
  k.tube(r * 1.02, r * 1.02, 0.03, x, h * 0.56, z, fine({ paint: DARK, skin: 'plain' }), 16);
  // A hatch on top inside a rail, and a ladder in its cage.
  k.tube(0.09, 0.09, 0.1, x, h + r * 0.45, z, fine({ paint: DARK, skin: 'plain' }), 8);
  k.ring(r * 0.62, 0.012, x, h + r * 0.36 + 0.13, z, fine(steelPlain), 16);
  for (let q = 0; q < 6; q++) {
    const a = (q * PI) / 3;
    k.rod([x + Math.cos(a) * r * 0.62, h + r * 0.3, z + Math.sin(a) * r * 0.62], [x + Math.cos(a) * r * 0.62, h + r * 0.36 + 0.13, z + Math.sin(a) * r * 0.62], 0.009, tiny(steelPlain));
  }
  const [lx, lz] = [x + r * 0.5, z + r * 0.92];
  k.both((s) => k.rod([lx + s * 0.055, 0.1, lz], [lx + s * 0.055, h + 0.1, lz], 0.011, fine(steelPlain)));
  for (let q = 0; q < h * 6; q++) k.box(0.11, 0.012, 0.012, lx, 0.25 + q * 0.16, lz, tiny(steelPlain));
  for (let q = 1; q < h * 2; q++) k.ring(0.1, 0.008, lx, 0.5 + q * 0.42, lz + 0.05, tiny(steelPlain), 8);
  k.tube(0.05, 0.05, 0.05, x - r * 0.95, 0.45, z + r * 0.3, tiny({ paint: 0xc8402c, skin: 'hub', scale: 'fit', turn: [0, 0, PI / 2] }), 9);
}

/** A tank lying along x on cradles. */
function drum(k: Kit, x: number, y: number, z: number, long: number, r: number, look: Look = {}): void {
  k.pipe(r, r, long, x, y, z, look, 16);
  k.both((s) => {
    k.ball(r, x + (s * long) / 2, y, z, { ...look, skin: 'plain' }, 1, 12);
    k.pipe(r * 1.05, r * 1.05, 0.08, x + s * long * 0.28, y, z, { paint: 'trim', skin: 'plain' }, 16);
    k.block(0.2, y, r * 1.7, 0.12, r * 1.5, 0, x + s * long * 0.28, y / 2, z, dark);
    if (r > 0.18) k.rod([x + s * 0.12, y + r * 0.96, z], [x + s * 0.12, y + r * 1.5, z], 0.018, tiny(steelPlain));
  });
  k.tube(r * 0.3, r * 0.3, r * 0.3, x, y + r * 1.02, z, fine(steelPlain), 9);
  k.ring(r * 0.24, r * 0.05, x, y + r * 1.36, z, fine({ paint: 0xc8402c, skin: 'plain' }), 10);
  k.pipe(r * 0.2, r * 0.2, 0.03, x + long / 2 + r * 0.98, y, z, fine({ paint: 0xf4f0e2, skin: 'plain' }), 9);
}

/** A fan in a round housing, blowing up. */
function fan(k: Kit, x: number, y: number, z: number, r: number, turns = 1.6): void {
  k.tube(r * 1.14, r * 1.14, 0.18, x, y + 0.09, z, { paint: DARK, skin: 'vent', scale: 3 }, 16);
  k.tube(r, r, 0.02, x, y + 0.185, z, { paint: BLACK, skin: 'plain' }, 14);
  for (let b = 0; b < 3; b++) k.box(r * 1.9, 0.02, r * 0.3, x, y + 0.21, z, { paint: STEEL, skin: 'plain', turn: [0, (b * PI) / 3, 0], rig: Kit.rotor(x, z, turns) });
  k.tube(r * 0.22, r * 0.18, 0.05, x, y + 0.23, z, fine({ paint: 'trim', skin: 'plain' }), 9);
  for (const q of [1.13, 0.72, 0.4]) k.ring(r * q, 0.01 + (q > 1 ? 0.014 : 0), x, y + 0.255, z, q > 1 ? fine(steelPlain) : tiny(steelPlain), 16);
  k.box(r * 2.2, 0.012, 0.016, x, y + 0.255, z, tiny(steelPlain));
}

/** A cogwheel standing upright, facing the player; it lies flat with `flat`. `spin` in turns a second. */
function gear(k: Kit, r: number, x: number, y: number, z: number, flat = false, spin = 0, paint: Look['paint'] = BRASS): void {
  const rig = flat && spin ? { rig: Kit.rotor(x, z, spin) } : {};
  const turn: [number, number, number] = flat ? [0, 0, 0] : [PI / 2, 0, 0];
  k.tube(r, r, 0.16, x, y, z, { paint, skin: 'hub', scale: 'fit', turn, ...rig }, 14);
  for (let n = 0; n < 10; n++) {
    const a = (n * PI) / 5;
    const [c, s] = [Math.cos(a) * r * 1.06, Math.sin(a) * r * 1.06];
    k.box(r * 0.24, flat ? 0.15 : r * 0.24, flat ? r * 0.24 : 0.15, x + c, flat ? y : y + s, flat ? z + s : z, { paint, skin: 'plain', turn: flat ? [0, -a, 0] : [0, 0, a], ...rig });
  }
}

/** A lattice mast with four legs. */
function mast(k: Kit, x: number, z: number, wide: number, tall: number, from = 0, look: Look = { skin: 'plain' }): void {
  const t = wide * 0.35;
  const steps = 4;
  const at = (n: number): number => wide / 2 + (t / 2 - wide / 2) * (n / steps);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) k.rod([x + (sx * wide) / 2, from, z + (sz * wide) / 2], [x + (sx * t) / 2, from + tall, z + (sz * t) / 2], 0.035, look);
  for (let n = 0; n < steps; n++) {
    const [a, b, y0, y1] = [at(n), at(n + 1), from + (tall * n) / steps, from + (tall * (n + 1)) / steps];
    k.both((s) => {
      k.rod([x - a, y0, z + s * a], [x + b, y1, z + s * b], 0.022, look);
      k.rod([x + s * a, y0, z + a], [x + s * b, y1, z - b], 0.022, { ...look, fine: true });
      k.box(b * 2, 0.04, 0.04, x, y1, z + s * b, look);
      k.box(0.04, 0.04, b * 2, x + s * b, y1, z, look);
    });
  }
}

/** A dish on a stalk, turning. */
function dish(k: Kit, x: number, y: number, z: number, r: number, turns = 0.12): void {
  const rig = Kit.rotor(x, z, turns);
  k.tube(0.07, 0.06, 0.3, x, y + 0.15, z, { paint: DARK, rig }, 6);
  // A shallow bowl, tipped over: its back, then its inside.
  const rim = [0, 0.35, 0.7, 1].map((q) => new Vector2(q * r + 0.001, q * q * r * 0.4));
  const bowl = (points: Vector2[], look: Look): void => {
    k.add(new LatheGeometry(points, 14), x + r * 0.1, y + 0.38, z, { ...look, turn: [0, 0, -0.95], rig });
  };
  bowl(rim, { paint: 'trim', skin: 'plain' });
  bowl([...rim].reverse(), { paint: 0xe4e2da, skin: 'panel', scale: 1.5 });
  k.rod([x, y + 0.36, z], [x + r * 0.95, y + 0.4 + r * 0.7, z], 0.02, { paint: DARK, rig });
}

/** Stacked insulator discs with a cap: on everything electrical. */
function insulator(k: Kit, x: number, y: number, z: number, tall: number, r = 0.11, paint = 0x8a4b36): void {
  const n = Math.max(2, Math.round(tall / 0.13));
  k.tube(r * 0.45, r * 0.45, tall, x, y + tall / 2, z, { paint: DARK, skin: 'plain' }, 6);
  for (let q = 0; q < n; q++) k.tube(r, r * 0.7, 0.05, x, y + ((q + 0.5) * tall) / n, z, { paint, skin: 'plain', fine: q % 2 === 1 }, 9);
}

/** A transformer: a finned box with bushings on top. */
function transformer(k: Kit, x: number, z: number, w: number, h: number, d: number): void {
  k.box(w, h, d, x, h / 2 + 0.1, z, { skin: 'panel' });
  k.both((s) => k.box(w * 0.8, h * 0.8, 0.1, x, h / 2 + 0.1, z + s * (d / 2 + 0.05), { paint: SLATE, skin: 'vent', scale: 2, turn: [0, 0, PI / 2 * 0] }));
  for (const q of [-0.3, 0, 0.3]) {
    insulator(k, x + q * w, h + 0.1, z, 0.34);
    k.ball(0.055, x + q * w, h + 0.47, z, { paint: COPPER, skin: 'plain' }, 1, 6);
  }
}

/** A coil standing upright: copper windings round a core, with a glowing ball. */
function coil(k: Kit, x: number, y: number, z: number, r: number, tall: number, ball = r * 0.9): void {
  k.tube(r * 0.6, r * 0.5, tall, x, y + tall / 2, z, { paint: DARK, skin: 'plain' }, 10);
  const n = Math.round(tall / 0.16);
  for (let q = 0; q < n; q++) k.ring(r * (1 - (q / n) * 0.3), 0.05, x, y + ((q + 0.5) * tall) / n, z, { paint: COPPER, skin: 'plain' }, 14);
  k.ball(ball, x, y + tall + ball * 0.7, z, { paint: SPARK, skin: 'lamp', glow: true }, 1, 10);
}

function crates(k: Kit, x: number, z: number): void {
  k.box(0.72, 0.04, 0.42, x + 0.16, 0.14, z + 0.02, fine({ paint: 0x7a5f3c, skin: 'wood', scale: 4 }));
  for (const [dx, y, dz, a, turn, paint] of [[0, 0.3, 0, 0.3, 0.2, 0xa98455], [0.34, 0.28, 0.05, 0.26, -0.3, 0x8f6f48], [0.1, 0.55, 0, 0.21, 0.6, 0xa98455]] as const) {
    const look: Look = { paint, skin: 'wood', scale: 3, turn: [0, turn, 0] };
    k.box(a, a, a, x + dx, y, z + dz, look);
    for (const q of [-0.42, 0.42]) k.box(a * 1.06, a * 0.12, a * 1.06, x + dx, y + a * q, z + dz, tiny({ ...look, shade: 0.75 }));
  }
}

function barrels(k: Kit, x: number, z: number, paint: Look['paint'] = 'trim'): void {
  for (const [n, [dx, dz]] of ([[0, 0], [0.24, 0.04], [0.1, 0.22]] as const).entries()) {
    k.tube(0.11, 0.11, 0.3, x + dx, 0.27, z + dz, { paint, skin: 'panel', scale: 2, shade: 1 - n * 0.1 }, 10);
    for (const y of [0.13, 0.27, 0.41]) k.tube(0.118, 0.118, 0.02, x + dx, y, z + dz, fine({ paint, skin: 'plain', shade: 0.8 }), 10);
    k.tube(0.025, 0.025, 0.02, x + dx + 0.05, 0.43, z + dz, tiny({ paint: BLACK, skin: 'plain' }), 6);
  }
}

/** A flood lamp on a pole. */
function flood(k: Kit, x: number, z: number, tall = 1.3): void {
  k.box(0.16, 0.12, 0.16, x, 0.15, z, fine({ ...concrete, shade: 0.8 }));
  k.tube(0.04, 0.028, tall, x, tall / 2, z, { paint: DARK, skin: 'plain' }, 6);
  k.box(0.42, 0.03, 0.03, x, tall, z, dark);
  k.both((s) => {
    k.block(0.15, 0.11, 0.1, 0.12, 0.07, 0, x + s * 0.14, tall + 0.03, z, { paint: DARK, skin: 'plain', turn: [0.5, 0, 0] });
    k.box(0.12, 0.075, 0.02, x + s * 0.14, tall + 0.01, z + 0.055, { paint: LIGHT, skin: 'lamp', glow: true, turn: [0.5, 0, 0] });
  });
}

/** A mast with the owner's flag. */
function flag(k: Kit, x: number, y: number, z: number, tall = 0.9): void {
  k.tube(0.025, 0.02, tall, x, y + tall / 2, z, { paint: STEEL, skin: 'plain' }, 5);
  k.box(0.46, 0.28, 0.03, x + 0.24, y + tall - 0.16, z, { paint: 'trim', skin: 'cloth', turn: [0, 0.25, 0.04] });
}

/** An air unit for a roof. */
function vent(k: Kit, x: number, y: number, z: number, w = 0.4): void {
  k.box(w, w * 0.6, w, x, y + w * 0.36, z, { paint: STEEL, skin: 'vent', scale: 2.5 });
  k.box(w * 1.06, w * 0.07, w * 1.06, x, y + w * 0.68, z, fine({ paint: STEEL, skin: 'plain', shade: 1.1 }));
  k.tube(w * 0.34, w * 0.34, w * 0.05, x, y + w * 0.73, z, fine({ paint: BLACK, skin: 'hub', scale: 'fit' }), 12);
  k.both((s) => k.box(w * 0.1, w * 0.1, w * 0.9, x + s * w * 0.36, y + w * 0.04, z, tiny(dark)));
  k.rod([x + w * 0.5, y + w * 0.25, z], [x + w * 0.85, y + w * 0.05, z], w * 0.06, tiny({ paint: COPPER, skin: 'plain' }));
}

/** A pipe laid over several corners. */
function pipe(k: Kit, r: number, look: Look, ...points: readonly (readonly [number, number, number])[]): void {
  points.forEach((p, n) => {
    const next = points[n + 1];
    if (next) k.rod(p, next, r, look, 8);
    const other = next ?? points[n - 1]!;
    const long = Math.hypot(other[0] - p[0], other[1] - p[1], other[2] - p[2]);
    // Flanges where two lengths meet, and at the ends.
    const by = (d: number): [number, number, number] => [0, 1, 2].map((q) => p[q]! + ((other[q]! - p[q]!) * d) / long) as [number, number, number];
    k.rod(by(r * 1.5), by(r * 2.1), r * 1.45, fine({ ...look, shade: 0.8 }), 8);
    if (n > 0 && next) k.ball(r * 1.15, ...p, look, 1, 8);
    // Trestles under long level runs.
    if (next && Math.abs(next[1] - p[1]) < 0.01 && p[1] < 0.9 && long > 0.7) k.rod([(p[0] + next[0]) / 2, 0.1, (p[2] + next[2]) / 2], [(p[0] + next[0]) / 2, p[1], (p[2] + next[2]) / 2], r * 0.6, fine(dark));
  });
}

/** Sandbags in a ring of radius r, open toward the front. */
function sandbags(k: Kit, r: number, y = 0.2): void {
  for (let n = 0; n < 14; n++) {
    const a = (n / 14) * PI * 2;
    if (Math.abs(a - PI / 2) < 0.3) continue;
    for (const up of [0, 1]) k.box(0.34, 0.15, 0.19, Math.cos(a + up * 0.2) * r, y + up * 0.15, Math.sin(a + up * 0.2) * r, { paint: 0xa89468, skin: 'cloth', scale: 2, turn: [0, PI / 2 - a - up * 0.2, 0] });
  }
}

/** Gun barrels side by side along +x, `n` of them, tilted up by `rise` radians. */
function guns(k: Kit, x: number, y: number, long: number, r: number, apart: number, n: number, rise = 0): void {
  for (let q = 0; q < n; q++) {
    const z = (q - (n - 1) / 2) * apart;
    const [cx, cy] = [x + (Math.cos(rise) * long) / 2, y + (Math.sin(rise) * long) / 2];
    k.pipe(r, r * 0.85, long, cx, cy, z, { paint: DARK, skin: 'plain', turn: [0, 0, rise], ...recoil }, 9);
    k.pipe(r * 1.5, r * 1.5, long * 0.14, x + Math.cos(rise) * long * 0.94, y + Math.sin(rise) * long * 0.94, z, { paint: STEEL, skin: 'plain', turn: [0, 0, rise], ...recoil }, 9);
    k.pipe(r * 1.4, r * 1.4, long * 0.3, x + Math.cos(rise) * long * 0.18, y + Math.sin(rise) * long * 0.18, z, { paint: STEEL, skin: 'plain', turn: [0, 0, rise], ...recoil, fine: true }, 9);
  }
}

const CIVIL: Record<string, BuildingModel> = {
  siteOffice: {
    base: (k) => {
      slab(k, 4, 4);
      // A block of offices with a crane growing out of it.
      hall(k, 2.5, 1.5, 2.2, -0.45, -0.35, { paint: CREAM, skin: 'windows', scale: 0.75 }, { paint: 'trim', skin: 'concrete' });
      hall(k, 1.5, 2.3, 1.3, -0.75, -0.7, { paint: CREAM, skin: 'windows', scale: 0.75 }, trim);
      k.box(2.56, 0.26, 2.26, -0.45, 0.95, -0.35, { skin: 'panel' });
      k.box(1.56, 0.2, 1.36, -0.75, 1.95, -0.7, { skin: 'panel' });
      shed(k, 1.5, 0.75, 1.1, 0.85, 1.1, 0.3, { skin: 'ribs' });
      door(k, 0.85, 1.66, 0.8, 0.55);
      k.box(1.0, 0.36, 0.5, -0.6, 0.3, 0.95, { paint: GLASS, skin: 'glass', scale: 0.8 });
      k.box(1.15, 0.06, 0.62, -0.6, 0.52, 0.97, { paint: HAZARD, skin: 'hazard' });
      // The tower crane.
      mast(k, 1.3, -1.2, 0.42, 3.0, 0.1, { paint: HAZARD, skin: 'plain' });
      const rig = Kit.rotor(1.3, -1.2, 0.025);
      k.box(0.36, 0.3, 0.3, 1.3, 3.2, -1.2, { rig });
      k.box(2.5, 0.12, 0.14, 0.5, 3.4, -1.2, { paint: HAZARD, skin: 'grate', scale: 2, rig });
      k.box(0.9, 0.1, 0.14, 1.75, 3.4, -1.2, { paint: HAZARD, skin: 'grate', scale: 2, rig });
      k.box(0.32, 0.34, 0.26, 2.05, 3.24, -1.2, { ...concrete, rig });
      k.rod([-0.45, 3.35, -1.2], [-0.45, 2.7, -1.2], 0.012, { paint: BLACK, skin: 'plain', rig });
      k.box(0.12, 0.12, 0.1, -0.45, 2.66, -1.2, { paint: DARK, rig });
      vent(k, 0.4, 1.55, -0.9);
      flag(k, -1.3, 2.35, -0.2);
      crates(k, -1.5, 1.35);
      flood(k, -1.75, -1.7);
    },
  },
  generatorYard: {
    smoke: [[-0.55, 1.55, 0.42, 0.3, 0.4], [-0.55, 1.55, -0.42, 0.3, 0.4]],
    base: (k) => {
      slab(k, 2, 2);
      k.both((s) => {
        k.box(1.4, 0.62, 0.56, -0.05, 0.45, s * 0.42, { skin: 'vent', scale: 1.2 });
        k.box(1.44, 0.08, 0.6, -0.05, 0.8, s * 0.42, trim);
        k.tube(0.07, 0.07, 0.75, -0.55, 1.15, s * 0.42, { paint: DARK, skin: 'plain' }, 7);
        k.box(0.16, 0.05, 0.12, -0.55, 1.52, s * 0.42, { paint: STEEL });
        fan(k, 0.32, 0.83, s * 0.42, 0.2, 2.4);
        k.box(0.06, 0.16, 0.2, 0.67, 0.5, s * 0.42, { paint: 0x5dff7a, skin: 'lamp', glow: true, fine: true });
      });
      drum(k, 0.1, 0.34, 0.86, 0.7, 0.13, { paint: STEEL });
      pipe(k, 0.04, { paint: COPPER, skin: 'plain' }, [0.75, 0.3, 0.42], [0.86, 0.3, 0.42], [0.86, 0.3, -0.42], [0.75, 0.3, -0.42]);
    },
  },
  batchingPlant: {
    base: (k) => {
      slab(k, 3, 3);
      silo(k, -0.95, -0.85, 0.42, 2.1);
      silo(k, 0.0, -0.95, 0.42, 2.1);
      // The mixer house on legs, over the lane where trucks tip.
      for (const [x, z] of [[0.5, -0.2], [1.2, -0.2], [0.5, 0.6], [1.2, 0.6]] as const) k.box(0.1, 1.0, 0.1, x, 0.5, z, dark);
      hall(k, 1.0, 0.7, 1.1, 0.85, 0.2, { skin: 'ribs' });
      k.at(0, 0.95, 0, () => hall(k, 1.0, 0.7, 1.1, 0.85, 0.2, { skin: 'ribs' }));
      k.block(0.24, 0.3, 0.24, 0.8, 0.8, 0, 0.85, 0.82, 0.2, steel);
      // A belt from the scrap hopper up to it.
      k.box(1.9, 0.1, 0.34, -0.35, 0.98, 0.35, { paint: BLACK, skin: 'track', turn: [0, 0, 0.72] });
      k.both((s) => k.box(1.95, 0.16, 0.05, -0.35, 0.98, 0.35 + s * 0.2, { paint: HAZARD, skin: 'plain', turn: [0, 0, 0.72] }));
      k.block(0.5, 0.4, 0.5, 0.95, 0.95, 0, -0.95, 0.4, 0.55, { skin: 'ribs' });
      k.box(0.8, 0.06, 0.8, -0.95, 0.58, 0.55, { paint: RUST, skin: 'scrap' });
      pipe(k, 0.05, { paint: STEEL, skin: 'plain' }, [0, 2.3, -0.95], [0.85, 2.3, -0.95], [0.85, 1.75, 0]);
      k.box(1.3, 0.05, 0.8, 0.5, 0.14, 1.05, { paint: HAZARD, skin: 'hazard' });
      flood(k, 1.3, -1.3);
    },
  },
  quarryPit: {
    base: (k) => {
      // A pit with steps, a jaw crusher and a heap.
      k.box(2.9, 0.1, 2.9, 0, 0.02, 0, { paint: 0x8a7a64, skin: 'scrap', shade: 0.7 });
      for (const [r, y, s] of [[1.25, 0.09, 0.75], [0.95, 0.1, 0.55], [0.62, 0.11, 0.35]] as const) k.tube(r, r, 0.02, -0.2, y, -0.2, { paint: 0x9a8a70, skin: 'concrete', shade: s }, 12);
      for (let n = 0; n < 9; n++) {
        const a = n * 0.7 + 0.2;
        k.lump(0.26 + (n % 3) * 0.07, -0.2 + Math.cos(a) * 1.22, 0.1, -0.2 + Math.sin(a) * 1.22, { paint: 0xa08f74, skin: 'concrete' }, 0.7, n);
      }
      k.box(0.7, 0.5, 0.6, 0.95, 0.4, 0.85, { skin: 'panel' });
      k.block(0.5, 0.35, 0.5, 0.8, 0.75, 0, 0.95, 0.8, 0.85, { paint: 'trim', skin: 'ribs' });
      k.box(1.2, 0.08, 0.26, 0.15, 0.55, 0.95, { paint: BLACK, skin: 'track', turn: [0, 0, -0.45] });
      k.lump(0.5, -0.65, 0.12, 1.05, { paint: 0xa89a80, skin: 'scrap' }, 0.8, 12);
      // An arm digging.
      k.tube(0.24, 0.2, 0.24, 0.75, 0.24, -0.75, trim);
      k.box(0.42, 0.34, 0.36, 0.78, 0.5, -0.75);
      k.rod([0.65, 0.6, -0.75], [0.1, 1.15, -0.55], 0.06, { paint: HAZARD, skin: 'plain' });
      k.rod([0.1, 1.15, -0.55], [-0.3, 0.5, -0.4], 0.05, { paint: HAZARD, skin: 'plain' });
      k.block(0.22, 0.2, 0.24, 0.28, 0.28, 0, -0.32, 0.42, -0.4, dark);
    },
  },
  workerCamp: {
    base: (k) => {
      slab(k, 3, 2);
      // Site cabins, two of them stacked.
      const cabin = (x: number, y: number, z: number, look: Look): void => {
        k.box(1.3, 0.52, 0.62, x, y + 0.26, z, { skin: 'ribs', ...look });
        k.box(1.34, 0.06, 0.66, x, y + 0.54, z, trim);
        windows(k, x - 0.25, y + 0.32, z + 0.32, 0.6, 0.18, true);
        k.box(0.22, 0.4, 0.05, x + 0.4, y + 0.22, z + 0.32, { paint: DARK });
      };
      cabin(-0.7, 0.12, -0.5, {});
      cabin(-0.7, 0.72, -0.5, { paint: CREAM });
      cabin(0.7, 0.12, -0.5, { paint: CREAM });
      k.box(0.8, 0.05, 0.3, 0.35, 0.72, -0.1, { paint: STEEL, skin: 'grate', turn: [0, 0, 0.6] });
      // A canteen tent in front.
      k.block(1.1, 0.4, 0.8, 1.1, 0.06, 0, -0.55, 0.52, 0.45, { paint: 'trim', skin: 'cloth' });
      k.both((s) => k.both((t) => k.tube(0.02, 0.02, 0.4, -0.55 + s * 0.5, 0.2, 0.45 + t * 0.36, dark, 4)));
      k.box(0.7, 0.05, 0.24, -0.55, 0.32, 0.45, { paint: 0xa98455, skin: 'wood' });
      crates(k, 0.6, 0.5);
      flag(k, 1.3, 0.1, 0.7, 1.4);
    },
  },
  heavyEquipmentDepot: {
    smoke: [[0.72, 1.95, -1.15, 0.4, 0.4]],
    base: (k) => {
      slab(k, 4, 3);
      shed(k, 2.3, 1.25, 2.2, -0.65, -0.2, 0.5, { skin: 'ribs' });
      door(k, -1.2, 0.92, 0.95, 0.95);
      door(k, -0.1, 0.92, 0.95, 0.95);
      hall(k, 1.2, 0.85, 1.4, 1.15, -0.55, { paint: CREAM, skin: 'panel' });
      windows(k, 1.15, 0.6, 0.16, 0.9, 0.22, true);
      // A travelling crane over the yard.
      k.both((s) => {
        k.box(0.1, 1.5, 0.1, 1.15 + s * 0.6, 0.75, 1.05, { paint: HAZARD, skin: 'plain' });
      });
      k.box(1.4, 0.16, 0.16, 1.15, 1.52, 1.05, { paint: HAZARD, skin: 'hazard' });
      k.box(0.22, 0.14, 0.24, 1.3, 1.42, 1.05, dark);
      k.rod([1.3, 1.36, 1.05], [1.3, 0.8, 1.05], 0.015, { paint: BLACK, skin: 'plain' });
      k.box(0.44, 0.16, 0.3, 1.3, 0.74, 1.05, { paint: RUST, skin: 'scrap' });
      vent(k, 0.9, 0.9, -0.8);
      vent(k, 1.4, 0.9, -0.5, 0.3);
      chimney(k, 0.72, -1.15, 0.12, 1.9, { paint: STEEL, skin: 'ribs' });
      k.box(2.2, 0.03, 0.6, -0.65, 0.14, 1.2, { paint: HAZARD, skin: 'hazard' });
    },
  },
  surveyTower: {
    base: (k) => {
      slab(k, 2, 2);
      mast(k, 0, 0, 1.2, 2.2, 0.1, { paint: HAZARD, skin: 'plain' });
      k.box(0.9, 0.08, 0.9, 0, 2.3, 0, { paint: STEEL, skin: 'grate' });
      k.box(0.66, 0.42, 0.66, 0, 2.55, 0);
      windows(k, 0, 2.6, 0.34, 0.56, 0.2);
      k.box(0.8, 0.08, 0.8, 0, 2.8, 0, trim);
      dish(k, 0, 2.8, 0, 0.4);
      hall(k, 0.6, 0.5, 0.5, -0.5, 0.55, { paint: CREAM });
      // A levelling instrument on its tripod.
      for (const a of [0.5, 2.6, 4.7]) k.rod([0.6 + Math.cos(a) * 0.16, 0.1, 0.65 + Math.sin(a) * 0.16], [0.6, 0.5, 0.65], 0.018, { paint: 0xa98455, skin: 'plain', fine: true });
      k.box(0.16, 0.12, 0.1, 0.6, 0.55, 0.65, trim);
    },
  },
  pillbox: {
    base: (k) => {
      k.block(1.9, 0.62, 1.9, 1.45, 1.45, 0, 0, 0.31, 0, concrete);
      k.block(1.45, 0.2, 1.45, 1.3, 1.3, 0, 0, 0.72, 0, { paint: 'body', skin: 'concrete' });
      // Slits on every side.
      k.both((s) => {
        k.box(0.95, 0.12, 0.1, 0, 0.46, s * 0.81, { paint: BLACK, skin: 'plain' });
        k.box(0.1, 0.12, 0.95, s * 0.81, 0.46, 0, { paint: BLACK, skin: 'plain' });
        k.both((t) => k.box(0.24, 0.5, 0.24, s * 0.82, 0.25, t * 0.82, { paint: HAZARD, skin: 'hazard', scale: 2 }));
      });
      k.tube(0.4, 0.4, 0.1, 0, 0.86, 0, trim, 14);
    },
    top: (k) => {
      k.dome(0.36, 0, 0.88, 0, { paint: 'trim', skin: 'panel' }, 0.9, 12);
      k.box(0.24, 0.2, 0.34, 0.26, 1.02, 0, dark);
      guns(k, 0.3, 1.04, 0.8, 0.045, 0.15, 2);
    },
  },
  flakNest: {
    base: (k) => {
      slab(k, 2, 2);
      sandbags(k, 0.82);
      k.tube(0.5, 0.42, 0.42, 0, 0.3, 0, { skin: 'panel' }, 12);
      k.tube(0.46, 0.46, 0.08, 0, 0.54, 0, trim, 12);
      crates(k, 0.5, 0.75);
    },
    top: (k) => {
      k.both((s) => {
        k.block(0.5, 0.5, 0.08, 0.3, 0.08, 0, 0, 0.8, s * 0.26, trim);
        k.box(0.3, 0.2, 0.16, -0.2, 0.9, s * 0.42, { paint: DARK });
      });
      k.box(0.36, 0.26, 0.4, -0.05, 0.92, 0, dark);
      guns(k, 0.05, 0.98, 1.0, 0.04, 0.17, 2, 0.75);
      guns(k, 0.0, 1.1, 0.9, 0.04, 0.17, 2, 0.75);
      k.ring(0.13, 0.015, 0.1, 1.24, 0.3, { paint: BLACK, skin: 'plain', turn: [0, 0, 1.2], fine: true }, 10);
    },
  },
  concreteWall: {
    base: (k) => {
      k.block(0.7, 0.24, 0.7, 0.6, 0.6, 0, 0, 0.12, 0, concrete);
      k.block(0.58, 0.72, 0.58, 0.48, 0.48, 0, 0, 0.58, 0, { paint: 0xb7b2a6, skin: 'concrete' });
      k.box(0.54, 0.1, 0.54, 0, 0.97, 0, { paint: 'body', skin: 'concrete' });
      k.box(0.36, 0.06, 0.36, 0, 1.04, 0, trim);
    },
    arm: (k) => {
      // A road barrier: wide at the foot, narrow at the top.
      k.box(0.5, 0.2, 0.62, 0.25, 0.1, 0, concrete);
      k.box(0.5, 0.68, 0.3, 0.25, 0.44, 0, { paint: 0xb7b2a6, skin: 'concrete' });
      k.both((s) => k.box(0.5, 0.36, 0.05, 0.25, 0.28, s * 0.19, { ...concrete, turn: [-s * 0.45, 0, 0] }));
      k.box(0.5, 0.06, 0.34, 0.25, 0.8, 0, { paint: 'body', skin: 'concrete' });
    },
  },
  thickWall: {
    base: (k) => {
      k.block(1.0, 0.3, 1.0, 0.92, 0.92, 0, 0, 0.15, 0, concrete);
      k.box(0.84, 1.24, 0.84, 0, 0.74, 0, { paint: 0xa8a398, skin: 'concrete' });
      k.box(0.9, 0.12, 0.9, 0, 1.38, 0, { paint: 'body', skin: 'concrete' });
      k.both((s) => k.both((t) => k.box(0.22, 0.2, 0.22, s * 0.32, 1.53, t * 0.32, { paint: 0xb7b2a6, skin: 'concrete' })));
      k.box(0.3, 0.08, 0.3, 0, 1.46, 0, trim);
    },
    arm: (k) => {
      k.box(0.5, 0.3, 0.92, 0.25, 0.15, 0, concrete);
      k.box(0.5, 1.0, 0.66, 0.25, 0.7, 0, { paint: 0xb7b2a6, skin: 'concrete' });
      k.box(0.5, 0.08, 0.72, 0.25, 1.22, 0, { paint: 'body', skin: 'concrete' });
    },
  },
  materialsTestingLab: {
    base: (k) => {
      slab(k, 3, 3);
      hall(k, 1.6, 0.95, 2.4, -0.55, -0.1, { paint: CREAM, skin: 'panel' }, { paint: 'trim', skin: 'concrete' });
      windows(k, -0.55, 0.6, 1.12, 1.3, 0.3, true);
      k.box(1.66, 0.14, 2.46, -0.55, 0.3, -0.1);
      // The press: a beam bent between two columns.
      k.both((s) => k.tube(0.09, 0.09, 1.7, 0.85 + s * 0.4, 0.95, -0.5, steel, 9));
      k.box(1.1, 0.28, 0.5, 0.85, 1.8, -0.5, { skin: 'panel' });
      k.tube(0.16, 0.16, 0.5, 0.85, 1.45, -0.5, { paint: 'trim', skin: 'plain' });
      k.box(1.0, 0.26, 0.5, 0.85, 0.25, -0.5, dark);
      k.box(0.76, 0.2, 0.2, 0.85, 0.7, -0.5, { ...concrete, turn: [0, 0, 0.04] });
      // Test cylinders in rows.
      for (let n = 0; n < 8; n++) k.tube(0.09, 0.09, 0.28, 0.5 + (n % 4) * 0.24, 0.26, 0.55 + (n >> 2) * 0.28, { ...concrete, fine: n > 3 }, 8);
      vent(k, -0.9, 1.0, -0.8);
      fan(k, -0.3, 1.02, -0.6, 0.26);
    },
  },
  structuralResearchCenter: {
    base: (k) => {
      slab(k, 3, 3);
      // Floors stacked and turned, round a core.
      for (let n = 0; n < 5; n++) {
        const s = 1.75 - n * 0.16;
        k.box(s, 0.34, s, -0.3, 0.32 + n * 0.46, -0.3, { paint: GLASS, skin: 'windows', scale: 1, turn: [0, n * 0.2, 0], shade: 1.8 });
        k.box(s + 0.14, 0.1, s + 0.14, -0.3, 0.54 + n * 0.46, -0.3, { paint: n % 2 ? 'body' : CREAM, skin: 'concrete', turn: [0, n * 0.2, 0] });
      }
      k.box(1.0, 0.12, 1.0, -0.3, 2.5, -0.3, { ...trim, turn: [0, 0.8, 0] });
      k.tube(0.04, 0.01, 0.8, -0.3, 2.95, -0.3, steel, 5);
      // A shaking table with a frame on it.
      k.box(0.9, 0.16, 0.9, 0.95, 0.2, 0.9, { paint: HAZARD, skin: 'hazard' });
      mast(k, 0.95, 0.9, 0.5, 1.0, 0.28, { paint: 'trim', skin: 'plain' });
      hall(k, 1.0, 0.5, 0.7, -0.6, 1.0, { skin: 'panel' });
      windows(k, -0.6, 0.34, 1.36, 0.8, 0.18, true);
      flood(k, 1.3, -1.2);
    },
  },
  motorPool: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8d8b84, skin: 'concrete' });
      k.box(1.6, 0.03, 1.6, 0.4, 0.14, 0.45, { paint: HAZARD, skin: 'hazard', scale: 0.6 });
      k.box(1.3, 0.04, 1.3, 0.4, 0.145, 0.45, { paint: 0x6d6f70, skin: 'grate' });
      hall(k, 2.6, 0.9, 0.8, 0, -0.95, { skin: 'ribs' });
      door(k, 0.5, -0.54, 1.1, 0.66);
      windows(k, -0.8, 0.55, -0.54, 0.7, 0.22, true);
      // A lifting arm at each side, and a rack of tyres.
      k.both((s) => {
        k.tube(0.1, 0.09, 0.9, 0.4 + s * 0.85, 0.55, 0.5, { paint: 'trim', skin: 'plain' }, 8);
        k.box(0.5, 0.08, 0.14, 0.4 + s * 0.62, 0.9, 0.5, { paint: HAZARD, skin: 'plain' });
      });
      for (let n = 0; n < 4; n++) k.tube(0.2, 0.2, 0.13, -1.05, 0.2 + n * 0.14, 0.7, { paint: BLACK, skin: 'track', scale: 2 }, 10);
      barrels(k, -1.2, 0.05);
      vent(k, -0.6, 0.95, -0.95, 0.36);
    },
  },
  bastionCannon: {
    base: (k) => {
      k.block(1.95, 0.5, 1.95, 1.7, 1.7, 0, 0, 0.25, 0, concrete);
      k.tube(0.88, 0.76, 0.55, 0, 0.72, 0, { paint: 0xb0ab9e, skin: 'concrete' }, 8);
      k.tube(0.82, 0.82, 0.12, 0, 0.86, 0, { skin: 'panel' }, 8);
      k.tube(0.6, 0.6, 0.08, 0, 1.02, 0, trim, 14);
      k.both((s) => k.both((t) => k.block(0.36, 0.7, 0.36, 0.24, 0.24, 0, s * 0.76, 0.35, t * 0.76, { paint: HAZARD, skin: 'hazard', scale: 1.5 })));
    },
    top: (k) => {
      k.block(1.0, 0.46, 0.95, 0.7, 0.7, -0.05, -0.05, 1.28, 0, { paint: 'trim', skin: 'panel' });
      k.box(0.3, 0.36, 0.5, 0.46, 1.28, 0, dark);
      guns(k, 0.4, 1.3, 1.35, 0.11, 0, 1, 0.08);
      k.box(0.34, 0.3, 0.7, -0.6, 1.3, 0, { paint: 'body' });
      k.tube(0.13, 0.13, 0.08, -0.1, 1.54, 0.18, dark, 8);
    },
  },
  helipad: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x6d7073, skin: 'concrete' });
      k.tube(1.15, 1.15, 0.06, 0, 0.14, 0, { paint: 0x55585b, skin: 'concrete' }, 24);
      k.ring(1.12, 0.03, 0, 0.17, 0, { paint: HAZARD, skin: 'plain' }, 26);
      // A plain cross to aim for, in the owner's colour.
      k.box(1.2, 0.03, 0.26, 0, 0.18, 0, { paint: 'trim', skin: 'plain' });
      k.box(0.26, 0.032, 1.2, 0, 0.18, 0, { paint: 'trim', skin: 'plain' });
      for (let n = 0; n < 8; n++) {
        const a = (n * PI) / 4 + 0.39;
        k.ball(0.05, Math.cos(a) * 1.3, 0.16, Math.sin(a) * 1.3, { paint: 0x7dffb0, skin: 'lamp', glow: true }, 1, 5);
      }
      hall(k, 0.6, 0.6, 0.55, -1.1, -1.12, { skin: 'panel' });
      windows(k, -1.1, 0.42, -0.83, 0.46, 0.18, true);
      drum(k, 1.0, 0.36, -1.22, 0.6, 0.16, { paint: STEEL });
      flag(k, -1.3, 0.62, -1.3, 0.7);
    },
  },
  pileDriverArray: {
    base: (k) => {
      slab(k, 4, 4);
      k.box(3.2, 0.2, 3.2, 0, 0.18, 0, { paint: HAZARD, skin: 'hazard', scale: 0.6 });
      k.box(2.9, 0.22, 2.9, 0, 0.2, 0, { paint: 0x7c7f82, skin: 'panel' });
      // Four tall leads, each with a hammer over a pile, round a middle one.
      for (const [x, z] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]] as const) {
        k.both((s) => k.box(0.12, 2.5, 0.16, x + s * 0.24, 1.5, z, { skin: 'grate', scale: 2 }));
        k.box(0.7, 0.16, 0.3, x, 2.78, z, trim);
        k.box(0.34, 0.6, 0.34, x, 2.1, z, dark);
        k.tube(0.12, 0.12, 1.5, x, 1.05, z, { paint: STEEL, skin: 'plain' }, 9);
        k.tube(0.2, 0.2, 0.12, x, 0.36, z, { paint: 'body' }, 9);
      }
      mast(k, 0, 0, 0.8, 3.1, 0.3, { paint: 'trim', skin: 'plain' });
      k.tube(0.26, 0.26, 1.7, 0, 1.15, 0, { paint: 0xc05a2a, skin: 'ribs' }, 10);
      k.ball(0.18, 0, 3.5, 0, { paint: 0xffa040, skin: 'lamp', glow: true }, 1, 8);
      for (const [x, z] of [[0, 1.0], [0, -1.0]] as const) k.box(1.5, 0.12, 0.12, x, 1.7, z, steel);
      pipe(k, 0.05, { paint: BLACK, skin: 'plain' }, [-0.95, 0.4, 0.7], [-0.4, 0.35, 0.3], [0, 0.4, 0]);
      pipe(k, 0.05, { paint: BLACK, skin: 'plain' }, [0.95, 0.4, 0.7], [0.4, 0.35, 0.3], [0, 0.4, 0]);
    },
  },
};

const MECHANICAL: Record<string, BuildingModel> = {
  assemblyHall: {
    smoke: [[-1.55, 2.75, -1.45, 0.5, 0.4], [1.55, 2.75, -1.45, 0.5, 0.4]],
    base: (k) => {
      slab(k, 4, 4, { paint: 0x8b8f93, skin: 'concrete' });
      hall(k, 3.0, 1.35, 2.3, 0, -0.45, { paint: 0x8c6a56, skin: 'brick' }, dark);
      k.box(3.06, 0.2, 2.36, 0, 1.05, -0.45);
      sawtooth(k, 2.8, 2.1, 0, 1.4, -0.45, 4);
      // The tower with its great cogwheel for a clock.
      k.box(1.0, 2.6, 0.9, 0, 1.3, 0.75, { paint: 0x8c6a56, skin: 'brick' });
      k.box(1.1, 0.16, 1.0, 0, 2.6, 0.75);
      k.block(1.1, 0.5, 1.0, 0.3, 0.3, 0, 0, 2.92, 0.75, { paint: 'trim', skin: 'ribs' });
      gear(k, 0.4, 0, 2.05, 1.24);
      door(k, 0, 1.2, 0.7, 0.8, { paint: BRASS, skin: 'plain' });
      k.both((s) => {
        door(k, s * 1.02, 0.7, 0.7, 0.75, { paint: BRASS, skin: 'plain' });
        chimney(k, s * 1.55, -1.45, 0.16, 2.7);
        k.tube(0.3, 0.3, 0.9, s * 1.6, 0.5, 0.2, { skin: 'ribs' }, 12);
        k.dome(0.3, s * 1.6, 0.95, 0.2, trim, 0.5, 12);
        flood(k, s * 1.75, 1.75);
      });
      pipe(k, 0.06, { paint: BRASS, skin: 'plain' }, [1.6, 1.05, 0.2], [1.6, 1.5, 0.2], [1.6, 1.5, -1.0]);
      flag(k, 0, 3.15, 0.75, 0.7);
    },
  },
  combustionPlant: {
    smoke: [[-0.45, 2.05, -0.5, 0.5, 0.7], [0.35, 2.05, -0.5, 0.5, 0.7]],
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8b8f93, skin: 'concrete' });
      k.pipe(0.44, 0.44, 1.25, -0.15, 0.6, 0.3, { skin: 'panel' }, 14);
      for (const x of [-0.7, -0.15, 0.4]) k.pipe(0.47, 0.47, 0.08, x, 0.6, 0.3, { paint: BRASS, skin: 'plain' }, 14);
      k.pipe(0.24, 0.24, 0.06, 0.52, 0.6, 0.3, { paint: 0xff9a3a, skin: 'lamp', glow: true }, 10);
      hall(k, 1.6, 0.8, 0.7, 0, -0.5, { paint: 0x8c6a56, skin: 'brick' });
      chimney(k, -0.45, -0.5, 0.17, 2.0);
      chimney(k, 0.35, -0.5, 0.17, 2.0);
      gear(k, 0.26, 0.78, 0.5, 0.62);
      pipe(k, 0.06, { paint: BRASS, skin: 'plain' }, [-0.15, 1.0, 0.3], [-0.15, 1.25, 0.3], [-0.15, 1.25, -0.4]);
    },
  },
  salvageMill: {
    smoke: [[1.15, 2.35, -1.2, 0.45, 0.4]],
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8b8f93, skin: 'concrete' });
      hall(k, 1.7, 1.25, 1.5, 0.5, -0.65, { paint: 0x8c6a56, skin: 'brick' }, dark);
      sawtooth(k, 1.6, 1.4, 0.5, 1.28, -0.65, 2);
      // Two toothed rollers that grind scrap, in an open box.
      k.box(1.3, 0.7, 1.1, -0.7, 0.45, 0.65, { skin: 'panel' });
      k.box(1.1, 0.05, 0.9, -0.7, 0.81, 0.65, { paint: BLACK, skin: 'plain' });
      k.both((s) => {
        k.pipe(0.22, 0.22, 1.05, -0.7, 0.8, 0.65 + s * 0.23, { paint: STEEL, skin: 'track', turn: [0, 0, 0] }, 10);
        k.box(1.36, 0.16, 0.08, -0.7, 0.86, 0.65 + s * 0.55, trim);
      });
      gear(k, 0.3, 0.12, 0.55, 1.24);
      gear(k, 0.2, 0.58, 0.42, 1.24, false, 0, STEEL);
      k.lump(0.42, 0.95, 0.12, 0.75, { paint: RUST, skin: 'scrap' }, 0.8, 3);
      k.box(1.3, 0.08, 0.3, -0.35, 1.1, -0.15, { paint: BLACK, skin: 'track', turn: [0, 0.5, 0.35] });
      chimney(k, 1.15, -1.2, 0.16, 2.3);
      k.box(1.2, 0.04, 0.4, -0.7, 0.14, 1.28, { paint: HAZARD, skin: 'hazard' });
    },
  },
  fittersBarracks: {
    smoke: [[0.8, 1.75, -0.6, 0.3, 0.2]],
    base: (k) => {
      slab(k, 3, 2, { paint: 0x8b8f93, skin: 'concrete' });
      shed(k, 2.3, 0.85, 1.05, -0.15, -0.3, 0.42, { paint: 0x8c6a56, skin: 'brick' });
      door(k, -0.15, 0.24, 0.5, 0.6, { paint: BRASS, skin: 'plain' });
      k.both((s) => windows(k, -0.15 + s * 0.75, 0.55, 0.24, 0.6, 0.24, true));
      chimney(k, 0.8, -0.6, 0.1, 1.7);
      gear(k, 0.2, -0.15, 1.02, 0.28);
      // A drill yard with a target and racks.
      k.box(0.05, 0.5, 0.5, 1.25, 0.4, 0.45, { paint: CREAM, skin: 'wood' });
      k.tube(0.16, 0.16, 0.03, 1.21, 0.42, 0.45, { paint: 'trim', skin: 'plain', turn: [0, 0, PI / 2] }, 12);
      crates(k, -1.1, 0.6);
      flag(k, 1.2, 0.1, -0.7, 1.4);
    },
  },
  fabricationBay: {
    smoke: [[1.6, 2.05, -1.15, 0.4, 0.4]],
    base: (k) => {
      slab(k, 4, 3, { paint: 0x8b8f93, skin: 'concrete' });
      hall(k, 3.5, 1.2, 1.9, 0, -0.35, { skin: 'ribs' }, dark);
      sawtooth(k, 3.3, 1.7, 0, 1.24, -0.35, 5);
      door(k, -0.85, 0.62, 1.3, 1.0, { paint: BRASS, skin: 'plain' });
      door(k, 0.85, 0.62, 1.3, 1.0, { paint: BRASS, skin: 'plain' });
      // Robot arms at the doors.
      k.both((s) => {
        k.tube(0.14, 0.12, 0.22, s * 1.75, 0.24, 0.95, trim, 8);
        k.rod([s * 1.75, 0.3, 0.95], [s * 1.6, 0.95, 1.0], 0.06, { paint: BRASS, skin: 'plain' });
        k.rod([s * 1.6, 0.95, 1.0], [s * 1.2, 0.7, 1.1], 0.05, { paint: BRASS, skin: 'plain' });
        k.ball(0.06, s * 1.2, 0.68, 1.1, { paint: SPARK, skin: 'lamp', glow: true, fine: true }, 1, 5);
      });
      gear(k, 0.26, 0, 1.0, 0.66);
      chimney(k, 1.6, -1.15, 0.13, 2.0);
      k.box(3.3, 0.03, 0.6, 0, 0.14, 1.1, { paint: HAZARD, skin: 'hazard' });
    },
  },
  gyroTower: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8b8f93, skin: 'concrete' });
      k.tube(0.75, 0.6, 0.5, 0, 0.3, 0, { paint: 0x8c6a56, skin: 'brick' }, 12);
      k.tube(0.3, 0.2, 1.7, 0, 1.3, 0, { skin: 'panel' }, 10);
      for (const y of [0.9, 1.5]) k.tube(0.32, 0.3, 0.08, 0, y, 0, { paint: BRASS, skin: 'plain' }, 10);
      gear(k, 0.36, 0, 2.15, 0, true, 0.2);
      // Rings that turn about each other round a bright middle.
      const rig = Kit.rotor(0, 0, 0.35);
      k.ring(0.62, 0.045, 0, 2.75, 0, { paint: 'trim', skin: 'plain', turn: [0.5, 0, 0], rig }, 20);
      k.ring(0.5, 0.04, 0, 2.75, 0, { paint: BRASS, skin: 'plain', turn: [1.4, 0, 0.5], rig: Kit.rotor(0, 0, -0.5) }, 18);
      k.ball(0.2, 0, 2.75, 0, { paint: 0xffb648, skin: 'lamp', glow: true }, 1, 10);
      k.tube(0.03, 0.03, 0.6, 0, 2.45, 0, steel, 5);
      hall(k, 0.5, 0.45, 0.4, 0.6, 0.7, {});
    },
  },
  rotaryCannonTurret: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8b8f93, skin: 'concrete' });
      k.tube(0.85, 0.7, 0.4, 0, 0.3, 0, { skin: 'panel' }, 8);
      k.tube(0.5, 0.46, 0.4, 0, 0.66, 0, dark, 12);
      gear(k, 0.48, 0, 0.84, 0, true);
      k.both((s) => k.both((t) => k.box(0.26, 0.34, 0.26, s * 0.78, 0.25, t * 0.78, { paint: 'trim' })));
    },
    top: (k) => {
      k.block(0.8, 0.44, 0.7, 0.6, 0.5, -0.04, -0.06, 1.16, 0, trim);
      k.pipe(0.2, 0.2, 0.24, 0.4, 1.16, 0, dark, 12);
      // Six barrels in a bundle.
      for (let n = 0; n < 6; n++) k.pipe(0.032, 0.032, 0.95, 0.9, 1.16 + Math.sin((n * PI) / 3) * 0.1, Math.cos((n * PI) / 3) * 0.1, { paint: BLACK, skin: 'plain', ...recoil }, 6);
      for (const x of [0.75, 1.25]) k.pipe(0.145, 0.145, 0.06, x, 1.16, 0, { paint: BRASS, skin: 'plain', ...recoil }, 12);
      k.tube(0.2, 0.2, 0.3, -0.3, 1.14, 0.42, { paint: BRASS, skin: 'ribs', scale: 2, turn: [PI / 2, 0, 0] }, 10);
    },
  },
  flakTurret: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8b8f93, skin: 'concrete' });
      k.tube(0.8, 0.62, 0.55, 0, 0.38, 0, { skin: 'ribs' }, 12);
      k.tube(0.64, 0.64, 0.08, 0, 0.68, 0, { paint: BRASS, skin: 'plain' }, 14);
      crates(k, 0.55, 0.78);
    },
    top: (k) => {
      k.both((s) => k.block(0.62, 0.56, 0.12, 0.36, 0.12, 0, -0.02, 1.0, s * 0.36, trim));
      k.box(0.44, 0.34, 0.56, -0.04, 1.08, 0, dark);
      guns(k, 0.05, 1.2, 1.15, 0.05, 0.13, 4, 0.8);
      k.box(0.3, 0.2, 0.7, -0.34, 0.92, 0, { paint: 'body' });
    },
  },
  steelPlateWall: {
    base: (k) => {
      k.box(0.44, 0.98, 0.44, 0, 0.49, 0, dark);
      k.box(0.5, 0.12, 0.5, 0, 0.1, 0, steel);
      k.box(0.5, 0.1, 0.5, 0, 0.98, 0, trim);
      k.tube(0.12, 0.12, 0.1, 0, 1.06, 0, { paint: BRASS, skin: 'plain' }, 8);
    },
    arm: (k) => {
      k.box(0.5, 0.78, 0.16, 0.25, 0.43, 0, { skin: 'panel', scale: 1.4 });
      k.box(0.5, 0.1, 0.24, 0.25, 0.84, 0, { paint: BRASS, skin: 'plain' });
      k.box(0.5, 0.1, 0.24, 0.25, 0.12, 0, dark);
      k.both((s) => k.rod([0.42, 0.06, s * 0.36], [0.42, 0.6, s * 0.08], 0.03, dark));
    },
  },
  machineShop: {
    smoke: [[1.1, 2.05, -1.1, 0.4, 0.4]],
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8b8f93, skin: 'concrete' });
      hall(k, 2.5, 1.0, 1.5, 0, -0.6, { paint: 0x8c6a56, skin: 'brick' }, dark);
      sawtooth(k, 2.4, 1.4, 0, 1.04, -0.6, 3);
      windows(k, -0.6, 0.6, 0.17, 1.0, 0.36, true);
      door(k, 0.65, 0.17, 0.8, 0.7, { paint: BRASS, skin: 'plain' });
      // A train of cogwheels in the yard, turning.
      gear(k, 0.46, -0.75, 0.32, 0.85, true, 0.12);
      gear(k, 0.3, 0.06, 0.32, 0.95, true, -0.18, STEEL);
      gear(k, 0.2, 0.55, 0.32, 0.75, true, 0.27);
      for (const [x, z] of [[-0.75, 0.85], [0.06, 0.95], [0.55, 0.75]] as const) k.tube(0.06, 0.06, 0.4, x, 0.32, z, dark, 6);
      barrels(k, 1.05, 0.85, 'body');
      chimney(k, 1.1, -1.1, 0.13, 2.0);
    },
  },
  provingGrounds: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8b8f93, skin: 'concrete' });
      hall(k, 1.2, 1.6, 1.2, -0.75, -0.75, { skin: 'panel' });
      windows(k, -0.75, 1.3, -0.13, 1.0, 0.3);
      dish(k, -0.75, 1.65, -0.75, 0.32);
      // A test frame with a mech's leg hanging in it.
      k.both((s) => {
        k.box(0.14, 2.3, 0.14, 0.75 + s * 0.6, 1.2, -0.45, { paint: 'trim', skin: 'panel' });
        k.box(0.14, 2.3, 0.14, 0.75 + s * 0.6, 1.2, 0.55, { paint: 'trim', skin: 'panel' });
        k.box(0.16, 0.16, 1.16, 0.75 + s * 0.6, 2.35, 0.05, trim);
      });
      k.box(1.3, 0.2, 0.24, 0.75, 2.38, 0.05, { paint: BRASS, skin: 'hazard' });
      k.rod([0.75, 2.3, 0.05], [0.85, 1.35, 0.05], 0.13, { skin: 'panel' });
      k.rod([0.85, 1.35, 0.05], [0.65, 0.5, 0.05], 0.1, { paint: STEEL });
      k.ball(0.16, 0.85, 1.35, 0.05, { paint: BRASS, skin: 'plain' }, 1, 8);
      k.block(0.7, 0.2, 0.44, 0.45, 0.32, 0, 0.7, 0.42, 0.05, dark);
      // Dented targets.
      for (const x of [-1.1, -0.55]) k.box(0.4, 0.5, 0.08, x, 0.36, 0.95, { paint: RUST, skin: 'scrap', turn: [-0.2, x, 0] });
      k.box(2.7, 0.03, 0.3, 0, 0.14, 1.3, { paint: HAZARD, skin: 'hazard' });
    },
  },
  repairGantry: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8b8f93, skin: 'concrete' });
      k.box(1.9, 0.04, 1.9, 0, 0.14, 0.2, { paint: 0x5f6468, skin: 'grate' });
      k.both((s) => {
        k.block(0.36, 1.6, 0.5, 0.24, 0.36, 0, s * 1.2, 0.85, 0.2, { skin: 'panel' });
        k.box(0.42, 0.14, 0.6, s * 1.2, 1.66, 0.2, trim);
        gear(k, 0.2, s * 1.2, 1.1, 0.5);
      });
      k.box(2.7, 0.24, 0.3, 0, 1.76, 0.2, { paint: HAZARD, skin: 'hazard', scale: 0.8 });
      k.box(0.36, 0.26, 0.44, 0.3, 1.62, 0.2, dark);
      k.rod([0.3, 1.5, 0.2], [0.3, 0.95, 0.2], 0.02, { paint: BLACK, skin: 'plain' });
      k.rod([0.3, 0.95, 0.2], [0.1, 0.7, 0.3], 0.04, { paint: BRASS, skin: 'plain' });
      k.rod([0.3, 0.95, 0.2], [0.5, 0.7, 0.3], 0.04, { paint: BRASS, skin: 'plain' });
      hall(k, 2.0, 0.6, 0.55, 0, -1.1, { paint: 0x8c6a56, skin: 'brick' });
      windows(k, 0, 0.4, -0.81, 1.6, 0.18, true);
      barrels(k, -1.2, 1.1);
    },
  },
  twinHowitzerTurret: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8b8f93, skin: 'concrete' });
      k.block(1.8, 0.4, 1.8, 1.4, 1.4, 0, 0, 0.3, 0, { skin: 'panel' });
      k.tube(0.66, 0.6, 0.3, 0, 0.62, 0, dark, 12);
      gear(k, 0.58, 0, 0.8, 0, true);
    },
    top: (k) => {
      k.block(1.15, 0.5, 1.15, 0.8, 0.9, -0.1, -0.12, 1.12, 0, trim);
      k.box(0.3, 0.4, 0.8, -0.62, 1.12, 0, { paint: 'body', skin: 'vent', scale: 2 });
      guns(k, 0.15, 1.22, 1.3, 0.1, 0.44, 2, 0.5);
      k.both((s) => k.pipe(0.05, 0.05, 0.6, 0.34, 1.12, s * 0.22, { paint: BRASS, skin: 'plain', turn: [0, 0, 0.5], fine: true }, 6));
    },
  },
  grandTrebuchet: {
    base: (k) => {
      slab(k, 4, 4, { paint: 0x8b8f93, skin: 'concrete' });
      k.box(3.0, 0.24, 2.6, 0, 0.22, 0, { skin: 'panel' });
      // Two frames carry the axle; the arm leans back with a wrecking slug in its sling.
      k.both((s) => {
        k.rod([-0.9, 0.3, s * 0.8], [0.1, 2.2, s * 0.55], 0.12, { skin: 'panel' });
        k.rod([1.1, 0.3, s * 0.8], [0.1, 2.2, s * 0.55], 0.12, { skin: 'panel' });
        k.box(1.5, 0.14, 0.14, 0.1, 1.05, s * 0.7, trim);
        gear(k, 0.5, 0.1, 2.2, s * 0.75);
        k.tube(0.4, 0.4, 0.3, -1.25, 0.6, s * 0.95, { paint: 'trim', skin: 'ribs', turn: [PI / 2, 0, 0] }, 12);
      });
      k.tube(0.1, 0.1, 1.7, 0.1, 2.2, 0, { paint: STEEL, skin: 'plain', turn: [PI / 2, 0, 0] }, 9);
      k.rod([-1.55, 0.95, 0], [1.1, 3.0, 0], 0.13, { paint: BRASS, skin: 'panel' });
      k.box(0.8, 0.8, 0.75, 1.15, 2.5, 0, { paint: DARK, skin: 'panel' });
      k.box(0.86, 0.14, 0.8, 1.15, 2.9, 0, trim);
      k.ball(0.34, -1.55, 0.62, 0, { paint: 0x4a4d52, skin: 'scrap' }, 1, 10);
      k.rod([-1.55, 0.95, 0.1], [-1.55, 0.6, 0.3], 0.02, { paint: BLACK, skin: 'plain' });
      hall(k, 0.8, 0.6, 0.6, 1.3, 1.45, { paint: 0x8c6a56, skin: 'brick' });
      flag(k, -1.6, 0.1, -1.6, 1.5);
      crates(k, -1.5, 1.5);
    },
  },
};

const PALE = 0xc9ccd2;
const ELECTRICAL: Record<string, BuildingModel> = {
  mainSubstation: {
    base: (k) => {
      slab(k, 4, 4, { paint: 0x8f949c, skin: 'concrete' });
      hall(k, 2.2, 1.5, 1.7, -0.6, -0.7, { paint: PALE, skin: 'panel' });
      k.box(2.26, 0.34, 1.76, -0.6, 1.05, -0.7);
      windows(k, -0.6, 1.05, 0.2, 1.8, 0.24, true);
      k.box(0.9, 0.7, 0.8, -0.9, 1.9, -0.8);
      k.box(1.0, 0.1, 0.9, -0.9, 2.3, -0.8, trim);
      door(k, -0.6, 0.2, 0.7, 0.6);
      transformer(k, 1.15, -1.0, 0.8, 0.8, 0.7);
      transformer(k, 1.15, 0.05, 0.8, 0.8, 0.7);
      // The great coil in the forecourt.
      k.tube(0.6, 0.5, 0.3, 0.2, 0.25, 1.15, trim, 12);
      coil(k, 0.2, 0.4, 1.15, 0.36, 1.5, 0.3);
      // A line gantry at the back.
      k.both((s) => k.box(0.1, 2.5, 0.1, 0.9 + s * 0.75, 1.25, -1.7, { paint: STEEL, skin: 'grate', scale: 2 }));
      k.box(1.8, 0.12, 0.12, 0.9, 2.5, -1.7, { paint: STEEL, skin: 'grate', scale: 2 });
      for (const x of [0.4, 0.9, 1.4]) {
        insulator(k, x, 2.12, -1.7, 0.34);
        k.rod([x, 2.12, -1.7], [1.15 + (x - 0.9) * 0.5, 1.35, -1.0], 0.015, { paint: BLACK, skin: 'plain', fine: true });
      }
      k.both((s) => k.box(0.12, 0.5, 1.6, -0.6 + s * 1.1, 0.35, 1.1, { skin: 'hazard' }));
      flag(k, -1.75, 0.1, 1.7, 1.5);
    },
  },
  turbinePlant: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8f949c, skin: 'concrete' });
      // A turbine under its casing, with the generator behind.
      k.pipe(0.52, 0.34, 0.7, 0.4, 0.55, 0.2, { paint: PALE, skin: 'panel' }, 14);
      k.pipe(0.52, 0.52, 0.4, -0.1, 0.55, 0.2, { skin: 'ribs' }, 14);
      k.pipe(0.44, 0.44, 0.5, -0.55, 0.55, 0.2, { paint: 'trim', skin: 'vent', scale: 2 }, 14);
      k.ring(0.5, 0.05, 0.02, 0.55, 0.2, { paint: COPPER, skin: 'plain', turn: [0, 0, PI / 2] }, 16);
      hall(k, 1.7, 0.7, 0.55, 0, -0.62, { paint: PALE, skin: 'panel' });
      fan(k, -0.4, 0.74, -0.62, 0.22, 3);
      fan(k, 0.15, 0.74, -0.62, 0.22, 3);
      insulator(k, 0.65, 0.74, -0.62, 0.5);
      k.ball(0.08, 0.65, 1.3, -0.62, { paint: SPARK, skin: 'lamp', glow: true }, 1, 7);
      pipe(k, 0.07, { paint: STEEL, skin: 'plain' }, [0.76, 0.55, 0.2], [0.86, 0.55, 0.2], [0.86, 0.55, -0.4]);
    },
  },
  smelter: {
    smoke: [[-0.45, 2.1, -0.4, 0.8, 0.5], [-1.15, 2.25, -1.15, 0.4, 0.4]],
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8f949c, skin: 'concrete' });
      // An arc furnace: three electrodes into a glowing pot.
      k.tube(0.75, 0.85, 0.9, -0.45, 0.6, -0.4, { skin: 'panel' }, 14);
      k.tube(0.9, 0.9, 0.1, -0.45, 1.05, -0.4, trim, 14);
      k.tube(0.7, 0.7, 0.03, -0.45, 1.11, -0.4, { paint: 0xffa040, skin: 'lamp', glow: true }, 14);
      for (const a of [0.4, 2.5, 4.6]) {
        k.tube(0.09, 0.09, 1.1, -0.45 + Math.cos(a) * 0.3, 1.6, -0.4 + Math.sin(a) * 0.3, { paint: BLACK, skin: 'plain' }, 8);
        k.tube(0.12, 0.12, 0.14, -0.45 + Math.cos(a) * 0.3, 2.0, -0.4 + Math.sin(a) * 0.3, { paint: COPPER, skin: 'plain' }, 8);
      }
      k.box(0.16, 2.0, 0.2, 0.55, 1.05, -0.4, steel);
      k.box(1.1, 0.12, 0.2, 0.05, 2.1, -0.4, steel);
      transformer(k, 1.0, -0.9, 0.7, 0.7, 0.6);
      // Ingots cooling, and the scrap lane.
      for (let n = 0; n < 6; n++) k.block(0.36, 0.12, 0.18, 0.28, 0.12, 0, 0.75 + (n % 2) * 0.42, 0.2 + (n >> 1) * 0.13, 0.6, { paint: n < 2 ? 0xff8a40 : STEEL, skin: n < 2 ? 'lamp' : 'plain', glow: n < 2 });
      k.box(0.9, 0.3, 0.7, -0.75, 0.25, 0.95, { skin: 'ribs' });
      k.box(0.8, 0.05, 0.6, -0.75, 0.41, 0.95, { paint: RUST, skin: 'scrap' });
      k.box(1.2, 0.03, 0.3, 0.6, 0.14, 1.2, { paint: HAZARD, skin: 'hazard' });
      chimney(k, -1.15, -1.15, 0.13, 2.2, { paint: STEEL, skin: 'ribs' });
    },
  },
  lineworkerDepot: {
    base: (k) => {
      slab(k, 3, 2, { paint: 0x8f949c, skin: 'concrete' });
      hall(k, 1.8, 0.9, 1.1, -0.45, -0.3, { paint: PALE, skin: 'panel' });
      k.box(1.86, 0.2, 1.16, -0.45, 0.72, -0.3);
      door(k, -0.85, 0.27, 0.5, 0.5);
      windows(k, -0.05, 0.42, 0.27, 0.7, 0.22, true);
      // Line poles with cross-arms to train on, and cable reels.
      for (const x of [0.8, 1.25]) {
        k.tube(0.05, 0.04, 1.7, x, 0.95, -0.4, { paint: 0x6b4f38, skin: 'bark' }, 6);
        k.box(0.5, 0.06, 0.06, x, 1.65, -0.4, { paint: 0x6b4f38, skin: 'wood' });
        k.both((s) => insulator(k, x + s * 0.18, 1.68, -0.4, 0.16, 0.06));
      }
      k.tube(0.26, 0.26, 0.24, 0.75, 0.38, 0.5, { paint: COPPER, skin: 'ribs', turn: [PI / 2, 0, 0] }, 12);
      k.both((s) => k.tube(0.32, 0.32, 0.04, 0.75, 0.4, 0.5 + s * 0.14, { paint: 0xa98455, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }, 12));
      vent(k, -0.9, 0.95, -0.4, 0.34);
      flag(k, -1.35, 0.1, 0.7, 1.3);
    },
  },
  motorWorks: {
    base: (k) => {
      slab(k, 4, 3, { paint: 0x8f949c, skin: 'concrete' });
      hall(k, 2.4, 1.3, 2.0, -0.6, -0.3, { paint: PALE, skin: 'ribs' });
      k.box(2.46, 0.24, 2.06, -0.6, 1.05, -0.3);
      door(k, -1.15, 0.72, 0.9, 0.85);
      door(k, -0.05, 0.72, 0.9, 0.85);
      // A motor as large as a house: windings in a ring.
      k.pipe(0.62, 0.62, 0.9, 1.25, 0.75, -0.4, { skin: 'ribs' }, 16);
      k.both((s) => k.ring(0.5, 0.09, 1.25 + s * 0.46, 0.75, -0.4, { paint: COPPER, skin: 'plain', turn: [0, 0, PI / 2] }, 16));
      k.pipe(0.09, 0.09, 1.3, 1.25, 0.75, -0.4, { paint: STEEL, skin: 'plain' }, 8);
      k.box(1.0, 0.24, 1.0, 1.25, 0.2, -0.4, dark);
      fan(k, -1.1, 1.37, -0.6, 0.3);
      fan(k, -0.2, 1.37, -0.6, 0.3);
      transformer(k, 1.2, 0.9, 0.6, 0.4, 0.4);
      k.box(2.3, 0.03, 0.5, -0.6, 0.14, 1.1, { paint: HAZARD, skin: 'hazard' });
    },
  },
  signalMast: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8f949c, skin: 'concrete' });
      mast(k, 0, 0, 0.9, 3.2, 0.1, { paint: PALE, skin: 'plain' });
      for (const y of [1.6, 2.3]) k.both((s) => k.tube(0.2, 0.2, 0.07, s * 0.28, y, 0.18, { paint: 'trim', skin: 'plain', turn: [PI / 2, 0, 0] }, 12));
      const rig = Kit.rotor(0, 0, 0.2);
      k.box(1.1, 0.24, 0.06, 0, 2.95, 0.1, { paint: 'trim', skin: 'grate', scale: 2, rig });
      k.ball(0.09, 0, 3.4, 0, { paint: SPARK, skin: 'lamp', glow: true }, 1, 7);
      hall(k, 0.7, 0.55, 0.55, -0.45, 0.55, {});
      windows(k, -0.45, 0.4, 0.84, 0.5, 0.16, true);
      k.box(0.4, 0.5, 0.3, 0.55, 0.35, 0.6, { paint: SLATE, skin: 'vent', scale: 2 });
    },
  },
  fencePylon: {
    base: (k) => {
      k.tube(0.26, 0.2, 0.2, 0, 0.1, 0, concrete, 8);
      k.tube(0.09, 0.07, 1.2, 0, 0.7, 0, { skin: 'plain' }, 8);
      insulator(k, 0, 0.4, 0, 0.2, 0.14);
      insulator(k, 0, 1.0, 0, 0.2, 0.14);
      k.tube(0.12, 0.12, 0.06, 0, 1.3, 0, { paint: 'trim', skin: 'plain' }, 8);
      k.ball(0.11, 0, 1.42, 0, { paint: SPARK, skin: 'lamp', glow: true }, 1, 8);
    },
  },
  arcTower: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8f949c, skin: 'concrete' });
      k.block(1.4, 0.5, 1.4, 0.9, 0.9, 0, 0, 0.35, 0, { skin: 'panel' });
      k.tube(0.42, 0.42, 0.1, 0, 0.64, 0, trim, 12);
      k.both((s) => k.both((t) => insulator(k, s * 0.66, 0.12, t * 0.66, 0.4)));
      coil(k, 0, 0.66, 0, 0.34, 1.1, 0.01);
    },
    top: (k) => {
      // The ring that throws the arc.
      k.ring(0.42, 0.08, 0, 1.92, 0, { paint: COPPER, skin: 'plain' }, 18);
      k.ball(0.24, 0, 2.02, 0, { paint: SPARK, skin: 'lamp', glow: true }, 1, 10);
      k.rod([0.3, 1.92, 0], [0.72, 2.0, 0], 0.05, { paint: 'trim', skin: 'plain', ...recoil });
      k.ball(0.08, 0.76, 2.01, 0, { paint: SPARK, skin: 'lamp', glow: true, ...recoil }, 1, 7);
    },
  },
  sparkGapAA: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8f949c, skin: 'concrete' });
      k.tube(0.75, 0.55, 0.4, 0, 0.3, 0, { skin: 'panel' }, 8);
      k.tube(0.5, 0.5, 0.1, 0, 0.54, 0, trim, 12);
      transformer(k, -0.62, 0.66, 0.4, 0.3, 0.3);
    },
    top: (k) => {
      k.box(0.5, 0.36, 0.6, -0.06, 0.78, 0, { paint: 'trim' });
      // Two horns pointing up, with a spark between them.
      k.both((s) => {
        k.rod([0, 0.95, s * 0.2], [0.42, 1.62, s * 0.12], 0.05, { paint: COPPER, skin: 'plain', ...recoil });
        k.rod([0.42, 1.62, s * 0.12], [0.72, 2.0, s * 0.26], 0.04, { paint: COPPER, skin: 'plain', ...recoil });
        k.pipe(0.1, 0.1, 0.3, 0.12, 1.1, s * 0.18, { paint: 0x8a4b36, skin: 'ribs', scale: 3, turn: [0, 0, 1.0] }, 8);
      });
      k.ball(0.1, 0.44, 1.64, 0, { paint: SPARK, skin: 'lamp', glow: true, ...recoil }, 1, 7);
    },
  },
  powerElectronicsLab: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8f949c, skin: 'concrete' });
      hall(k, 2.5, 0.95, 1.4, 0, -0.6, { paint: PALE, skin: 'panel' });
      windows(k, 0, 0.6, 0.12, 2.1, 0.3, true);
      k.box(2.56, 0.14, 1.46, 0, 0.28, -0.6);
      // Cooling fins and a board of parts, like a circuit you can walk on.
      for (let n = 0; n < 6; n++) k.box(0.07, 0.34, 1.0, -0.95 + n * 0.17, 1.2, -0.6, { paint: SLATE, skin: 'plain' });
      k.box(2.4, 0.06, 0.95, 0, 0.16, 0.85, { paint: 0x2f7a52, skin: 'panel' });
      k.box(0.5, 0.14, 0.4, -0.55, 0.26, 0.85, { paint: BLACK, skin: 'plain' });
      for (const x of [0.15, 0.45, 0.75]) k.tube(0.1, 0.1, 0.34, x, 0.34, 0.7, { paint: 'trim', skin: 'plain' }, 9);
      k.box(0.6, 0.08, 0.1, 0.45, 0.23, 1.1, { paint: COPPER, skin: 'plain' });
      coil(k, 0.75, 1.0, -0.6, 0.2, 0.5, 0.14);
      vent(k, 0.25, 1.0, -0.8, 0.34);
    },
  },
  highVoltageLab: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8f949c, skin: 'concrete' });
      k.box(2.4, 0.4, 2.4, 0, 0.3, 0, { skin: 'panel' });
      k.box(2.46, 0.1, 2.46, 0, 0.5, 0, trim);
      // Two tall columns of rings, with a ball on each.
      k.both((s) => {
        insulator(k, s * 0.7, 0.5, -0.4, 1.5, 0.26, 0xb9bec6);
        k.ring(0.36, 0.08, s * 0.7, 2.02, -0.4, { paint: STEEL, skin: 'plain' }, 16);
        k.ball(0.34, s * 0.7, 2.32, -0.4, { paint: s > 0 ? COPPER : STEEL, skin: 'plain' }, 1, 12);
        k.both((t) => k.tube(0.05, 0.05, 1.0, s * 1.1, 0.6, t * 1.1, { paint: HAZARD, skin: 'plain' }, 5));
      });
      k.rod([-0.42, 2.34, -0.4], [0, 2.5, -0.4], 0.03, { paint: SPARK, skin: 'lamp', glow: true });
      k.rod([0, 2.5, -0.4], [0.42, 2.3, -0.4], 0.03, { paint: SPARK, skin: 'lamp', glow: true });
      hall(k, 1.6, 0.7, 0.6, 0, 0.85, { paint: PALE, skin: 'panel' });
      windows(k, 0, 0.5, 1.17, 1.3, 0.22, true);
    },
  },
  rewindShop: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8f949c, skin: 'concrete' });
      k.box(1.7, 0.04, 1.5, 0.3, 0.14, 0.5, { paint: HAZARD, skin: 'hazard', scale: 0.6 });
      k.box(1.4, 0.05, 1.2, 0.3, 0.145, 0.5, { paint: SLATE, skin: 'grate' });
      hall(k, 2.6, 0.8, 0.8, 0, -0.95, { paint: PALE, skin: 'ribs' });
      windows(k, -0.6, 0.5, -0.53, 1.0, 0.22, true);
      door(k, 0.6, -0.53, 0.9, 0.55);
      // Reels of copper wire feed a winding machine.
      for (const z of [-0.05, 0.5, 1.05]) {
        k.pipe(0.2, 0.2, 0.3, -1.05, 0.36, z, { paint: COPPER, skin: 'ribs', scale: 2 }, 12);
        k.both((s) => k.pipe(0.26, 0.26, 0.03, -1.05 + s * 0.17, 0.36, z, { paint: 'trim', skin: 'plain' }, 12));
      }
      k.both((s) => {
        k.box(0.12, 1.2, 0.12, 0.3 + s * 0.95, 0.7, 0.5, trim);
        insulator(k, 0.3 + s * 0.95, 1.3, 0.5, 0.2);
      });
      k.box(2.0, 0.1, 0.14, 0.3, 1.3, 0.5, { paint: PALE, skin: 'plain' });
    },
  },
  capacitorBank: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x8f949c, skin: 'concrete' });
      for (let n = 0; n < 6; n++) {
        const [x, z] = [-0.55 + (n % 3) * 0.55, n < 3 ? -0.4 : 0.35];
        k.tube(0.22, 0.22, 0.9, x, 0.55, z, { skin: 'plain' }, 12);
        k.tube(0.23, 0.23, 0.16, x, 0.72, z, { paint: 'trim', skin: 'plain' }, 12);
        k.tube(0.18, 0.14, 0.05, x, 1.02, z, steel, 10);
        insulator(k, x, 1.04, z, 0.16, 0.08);
      }
      k.both((s) => k.box(1.3, 0.05, 0.05, 0, 1.24, -0.03 + s * 0.38, { paint: COPPER, skin: 'plain' }));
      k.box(1.5, 0.2, 0.18, 0, 0.24, 0.78, { paint: SLATE, skin: 'vent', scale: 2 });
      k.box(1.1, 0.06, 0.03, 0, 0.26, 0.88, { paint: SPARK, skin: 'lamp', glow: true });
    },
  },
  blackoutPulseEmitter: {
    base: (k) => {
      slab(k, 4, 4, { paint: 0x8f949c, skin: 'concrete' });
      k.tube(1.6, 1.4, 0.4, 0, 0.3, 0, { skin: 'panel' }, 8);
      k.tube(1.42, 1.42, 0.08, 0, 0.52, 0, trim, 8);
      for (let n = 0; n < 4; n++) {
        const a = (n * PI) / 2 + PI / 4;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        insulator(k, c * 1.45, 0.5, s * 1.45, 0.9, 0.2);
        k.rod([c * 1.45, 1.4, s * 1.45], [c * 0.6, 2.3, s * 0.6], 0.07, { paint: 'trim', skin: 'plain' });
        k.ball(0.14, c * 1.45, 1.45, s * 1.45, { paint: SPARK, skin: 'lamp', glow: true }, 1, 8);
      }
      // A stack of rings round a glowing core, turning.
      k.tube(0.32, 0.26, 2.3, 0, 1.65, 0, { paint: SPARK, skin: 'lamp', glow: true, shade: 0.65 }, 12);
      for (const [n, y] of [0.8, 1.25, 1.7, 2.15].entries()) {
        const rig = Kit.rotor(0, 0, n % 2 ? 0.25 : -0.25);
        k.ring(0.85 - n * 0.09, 0.09, 0, y, 0, { paint: n % 2 ? COPPER : STEEL, skin: 'plain', rig }, 20);
        for (const a of [0, PI / 2, PI, PI * 1.5]) k.box(0.24, 0.2, 0.2, Math.cos(a) * (0.85 - n * 0.09), y, Math.sin(a) * (0.85 - n * 0.09), { turn: [0, -a, 0], rig });
      }
      k.tube(0.7, 0.2, 0.3, 0, 2.9, 0, { paint: 'trim', skin: 'panel' }, 14);
      k.ball(0.3, 0, 3.2, 0, { paint: SPARK, skin: 'lamp', glow: true }, 1, 12);
      transformer(k, 1.4, 0, 0.5, 0.6, 0.6);
      transformer(k, -1.4, 0, 0.5, 0.6, 0.6);
    },
  },
};

const PLASTER = 0xc4c8b4;
const glowing = (shade = 0.8): Look => ({ paint: ACID, skin: 'lamp', glow: true, shade: shade * 0.75 });
const piping: Look = { paint: 0xb9bdb2, skin: 'plain' };
const CHEMICAL: Record<string, BuildingModel> = {
  processControlCenter: {
    base: (k) => {
      slab(k, 4, 4, { paint: 0x90958a, skin: 'concrete' });
      hall(k, 2.0, 1.2, 1.7, -0.7, 0.5, { paint: PLASTER, skin: 'panel' });
      k.box(2.06, 0.3, 1.76, -0.7, 0.85, 0.5);
      windows(k, -0.7, 0.85, 1.4, 1.7, 0.24, true);
      door(k, -0.7, 1.37, 0.6, 0.5);
      // The control room, round and all glass, above the plant.
      k.tube(0.4, 0.4, 0.9, -0.9, 1.6, 0.3, { paint: PLASTER, skin: 'panel' }, 12);
      k.tube(0.75, 0.85, 0.34, -0.9, 2.15, 0.3, { paint: GLASS, skin: 'glass', scale: 1 }, 14);
      k.tube(0.92, 0.75, 0.16, -0.9, 2.4, 0.3, trim, 14);
      dish(k, -0.9, 2.45, 0.3, 0.26);
      // Columns and tanks, with pipes between them.
      silo(k, 1.1, -1.05, 0.5, 1.7);
      silo(k, 0.05, -1.2, 0.36, 2.5);
      silo(k, 1.25, 0.25, 0.4, 1.1, { paint: PLASTER });
      k.ball(0.42, -1.3, 0.75, -1.15, { skin: 'panel' }, 1, 14);
      k.ring(0.43, 0.04, -1.3, 0.75, -1.15, { paint: 'trim', skin: 'plain' }, 16);
      for (const a of [0.8, 2.4, 4, 5.5]) k.rod([-1.3 + Math.cos(a) * 0.36, 0.1, -1.15 + Math.sin(a) * 0.36], [-1.3 + Math.cos(a) * 0.3, 0.7, -1.15 + Math.sin(a) * 0.3], 0.03, dark);
      pipe(k, 0.06, piping, [0.05, 2.7, -1.2], [0.05, 2.85, -1.2], [1.1, 2.85, -1.05], [1.1, 1.9, -1.05]);
      pipe(k, 0.06, piping, [-1.3, 1.1, -1.15], [-1.3, 1.5, -1.15], [-0.3, 1.5, -1.2]);
      pipe(k, 0.06, piping, [1.25, 0.7, 0.6], [1.25, 0.3, 1.0], [0.4, 0.3, 1.0]);
      k.box(1.1, 0.12, 1.0, 1.1, 0.16, 1.35, { skin: 'hazard' });
      k.box(0.9, 0.05, 0.8, 1.1, 0.24, 1.35, glowing(0.7));
      flag(k, -1.75, 0.1, 1.7, 1.4);
    },
  },
  biogasDigester: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x90958a, skin: 'concrete' });
      k.tube(0.8, 0.8, 0.55, -0.05, 0.38, -0.05, { paint: PLASTER, skin: 'panel' }, 16);
      k.tube(0.84, 0.84, 0.1, -0.05, 0.62, -0.05, { paint: 'trim', skin: 'plain' }, 16);
      k.dome(0.78, -0.05, 0.66, -0.05, { skin: 'plain' }, 0.75, 16);
      for (let n = 0; n < 4; n++) k.at(-0.05, 0.66, -0.05, () => k.ring(0.78, 0.018, 0, 0, 0, { paint: DARK, skin: 'plain', turn: [PI / 2, 0, 0], fine: n > 1 }, 16), (n * PI) / 4);
      k.box(0.4, 0.4, 0.34, 0.7, 0.32, 0.72, { skin: 'vent', scale: 2 });
      pipe(k, 0.06, piping, [-0.05, 1.2, -0.05], [-0.05, 1.42, -0.05], [0.78, 1.42, 0.4], [0.78, 0.5, 0.7]);
      k.tube(0.05, 0.05, 1.3, -0.8, 0.75, 0.78, dark, 6);
      k.ball(0.07, -0.8, 1.44, 0.78, { paint: 0xffa040, skin: 'lamp', glow: true }, 1.3, 6);
    },
  },
  leachRefinery: {
    smoke: [[1.2, 1.95, -1.2, 0.35, 0.2]],
    base: (k) => {
      slab(k, 3, 3, { paint: 0x90958a, skin: 'concrete' });
      // Pools of leach, one above the other.
      for (const [x, z, y] of [[-0.75, 0.75, 0], [0.2, 0.75, 0.1], [1.0, 0.75, 0.2]] as const) {
        k.box(0.86, 0.3 + y, 1.0, x, (0.3 + y) / 2 + 0.1, z, { paint: PLASTER, skin: 'concrete' });
        k.box(0.72, 0.03, 0.86, x, 0.41 + y, z, glowing(0.75));
      }
      silo(k, -0.95, -0.75, 0.44, 1.5);
      silo(k, 0.0, -0.85, 0.44, 1.9);
      hall(k, 0.9, 1.0, 1.1, 0.95, -0.7, { skin: 'ribs' });
      windows(k, 0.95, 0.65, -0.14, 0.7, 0.2, true);
      pipe(k, 0.055, piping, [-0.95, 1.7, -0.75], [-0.95, 2.2, -0.75], [0, 2.2, -0.85], [0, 2.05, -0.85]);
      pipe(k, 0.055, { paint: 'trim', skin: 'plain' }, [0.3, 1.0, -0.5], [0.45, 1.0, 0.1], [0.3, 0.6, 0.4]);
      pipe(k, 0.055, piping, [-0.95, 0.9, -0.35], [-0.95, 0.6, 0.1], [-0.8, 0.5, 0.4]);
      k.box(2.7, 0.03, 0.2, 0, 0.14, 1.36, { paint: HAZARD, skin: 'hazard' });
      chimney(k, 1.2, -1.2, 0.1, 1.9, { paint: STEEL, skin: 'ribs' });
    },
  },
  musterHall: {
    base: (k) => {
      slab(k, 3, 2, { paint: 0x90958a, skin: 'concrete' });
      // A round-roofed hut with an airlock.
      k.pipe(0.66, 0.66, 2.0, -0.3, 0.3, -0.25, { skin: 'ribs' }, 18);
      k.both((s) => k.pipe(0.7, 0.7, 0.1, -0.3 + s * 0.95, 0.3, -0.25, { paint: 'trim', skin: 'plain' }, 18));
      k.box(0.7, 0.7, 0.5, -0.3, 0.42, 0.4, { paint: PLASTER });
      k.box(0.8, 0.08, 0.56, -0.3, 0.8, 0.4, trim);
      k.box(0.4, 0.5, 0.05, -0.3, 0.38, 0.66, { paint: DARK });
      k.box(0.44, 0.06, 0.06, -0.3, 0.68, 0.67, glowing(1));
      // Showers for the masks, and drums.
      k.both((s) => k.tube(0.03, 0.03, 1.0, 1.1 + s * 0.24, 0.6, 0.1, steel, 5));
      k.box(0.6, 0.06, 0.4, 1.1, 1.1, 0.1, { paint: HAZARD, skin: 'hazard' });
      barrels(k, 0.8, 0.62);
      barrels(k, -1.2, 0.6, 'body');
      flag(k, 1.3, 0.1, -0.7, 1.4);
    },
  },
  tankerDepot: {
    base: (k) => {
      slab(k, 4, 3, { paint: 0x90958a, skin: 'concrete' });
      k.pipe(0.95, 0.95, 2.3, -0.7, 0.35, -0.3, { skin: 'ribs' }, 20);
      for (const x of [-1.85, -0.7, 0.45]) k.pipe(1.0, 1.0, 0.14, x, 0.35, -0.3, { paint: 'trim', skin: 'plain' }, 20);
      k.box(2.0, 1.0, 0.9, -0.7, 0.55, 0.35, { paint: PLASTER });
      k.box(2.1, 0.1, 1.0, -0.7, 1.07, 0.35, trim);
      door(k, -1.2, 0.82, 0.8, 0.75);
      door(k, -0.2, 0.82, 0.8, 0.75);
      drum(k, 1.25, 0.62, -0.95, 0.8, 0.36);
      drum(k, 1.25, 0.62, 0.0, 0.8, 0.36);
      // The loading arm.
      k.tube(0.08, 0.08, 1.4, 1.4, 0.8, 0.95, steel, 7);
      pipe(k, 0.06, { paint: 'trim', skin: 'plain' }, [1.4, 1.5, 0.95], [0.75, 1.4, 1.1], [0.75, 0.9, 1.1]);
      k.box(2.2, 0.03, 0.5, -0.7, 0.14, 1.15, { paint: HAZARD, skin: 'hazard' });
    },
  },
  scrubberTower: {
    smoke: [[0, 2.6, 0, 0.8, 0.05]],
    base: (k) => {
      slab(k, 2, 2, { paint: 0x90958a, skin: 'concrete' });
      k.tube(0.5, 0.42, 2.1, 0, 1.15, 0, { paint: PLASTER, skin: 'panel' }, 14);
      for (const y of [0.5, 1.2, 1.9]) k.tube(0.54, 0.54, 0.12, 0, y, 0, { skin: 'plain' }, 14);
      k.tube(0.42, 0.6, 0.3, 0, 2.3, 0, trim, 14);
      fan(k, 0, 2.42, 0, 0.44, 1.2);
      dish(k, 0.72, 0.6, -0.6, 0.3);
      k.box(0.4, 0.5, 0.4, 0.72, 0.35, -0.6);
      pipe(k, 0.09, piping, [0.4, 0.8, 0.2], [0.8, 0.8, 0.5], [0.8, 0.2, 0.5]);
      pipe(k, 0.09, piping, [-0.4, 1.6, 0.2], [-0.8, 1.6, 0.5], [-0.8, 0.2, 0.5]);
      k.ball(0.1, -0.5, 0.7, 0.55, glowing(1), 1, 7);
    },
  },
  vaporSprayer: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x90958a, skin: 'concrete' });
      k.tube(0.6, 0.45, 0.6, 0, 0.4, 0, { skin: 'panel' }, 12);
      k.tube(0.5, 0.5, 0.1, 0, 0.74, 0, trim, 12);
      k.both((s) => {
        k.tube(0.24, 0.24, 0.7, s * 0.68, 0.5, -0.6, { paint: 'body', skin: 'plain' }, 12);
        k.dome(0.24, s * 0.68, 0.85, -0.6, { paint: 'trim', skin: 'plain' }, 0.6, 12);
        pipe(k, 0.05, piping, [s * 0.68, 0.95, -0.6], [s * 0.4, 0.95, -0.3], [s * 0.2, 0.7, -0.1]);
      });
      barrels(k, 0.55, 0.6);
    },
    top: (k) => {
      k.ball(0.32, 0, 1.02, 0, { paint: 'trim', skin: 'panel' }, 1, 12);
      k.pipe(0.13, 0.1, 0.6, 0.5, 1.05, 0, { paint: STEEL, skin: 'plain', ...recoil }, 10);
      k.pipe(0.1, 0.24, 0.24, 0.9, 1.05, 0, { paint: 'body', skin: 'plain', ...recoil }, 12);
      k.pipe(0.16, 0.16, 0.02, 1.02, 1.05, 0, { ...glowing(1), ...recoil }, 10);
      k.pipe(0.13, 0.13, 0.5, -0.1, 1.38, 0, glowing(0.8), 10);
    },
  },
  flareStack: {
    base: (k) => {
      slab(k, 2, 2, { paint: 0x90958a, skin: 'concrete' });
      k.block(1.2, 0.5, 1.2, 0.8, 0.8, 0, 0, 0.35, 0, { skin: 'panel' });
      k.tube(0.24, 0.17, 1.6, 0, 1.3, 0, { paint: STEEL, skin: 'ribs' }, 10);
      k.tube(0.2, 0.2, 0.12, 0, 1.4, 0, { paint: 'trim', skin: 'plain' }, 10);
      for (const a of [0.8, 2.9, 5]) k.rod([Math.cos(a) * 0.8, 0.1, Math.sin(a) * 0.8], [0, 1.7, 0], 0.018, { paint: BLACK, skin: 'plain' });
      drum(k, 0, 0.32, 0.72, 0.8, 0.16);
    },
    top: (k) => {
      k.tube(0.26, 0.3, 0.2, 0, 2.15, 0, { paint: 'trim', skin: 'panel' }, 12);
      k.block(0.24, 0.5, 0.24, 0.02, 0.02, 0, 0, 2.45, 0, { paint: 0xffa040, skin: 'lamp', glow: true });
      k.pipe(0.07, 0.09, 0.6, 0.35, 2.28, 0, { paint: DARK, skin: 'plain', turn: [0, 0, 0.5], ...recoil }, 8);
    },
  },
  chainLinkFence: {
    base: (k) => {
      k.tube(0.13, 0.11, 0.12, 0, 0.06, 0, concrete, 7);
      k.tube(0.055, 0.055, 0.95, 0, 0.5, 0, { skin: 'plain' }, 7);
      k.ball(0.09, 0, 0.99, 0, { paint: 'trim', skin: 'plain' }, 1, 7);
    },
    arm: (k) => {
      k.box(0.5, 0.74, 0.025, 0.25, 0.48, 0, { paint: 0xaab09a, skin: 'grate', scale: 2.4 });
      for (const y of [0.88, 0.1]) k.box(0.5, 0.045, 0.045, 0.25, y, 0, { skin: 'plain' });
      k.rod([0.0, 0.92, 0.0], [0.0, 1.0, 0.18], 0.015, dark);
      k.rod([0, 1.0, 0.16], [0.5, 1.0, 0.16], 0.012, { paint: STEEL, skin: 'plain', fine: true });
      k.box(0.16, 0.16, 0.035, 0.4, 0.52, 0.02, { paint: 'trim', skin: 'hazard', scale: 4, fine: true });
    },
  },
  synthesisLab: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x90958a, skin: 'concrete' });
      hall(k, 1.8, 0.9, 1.4, -0.4, -0.6, { paint: PLASTER, skin: 'panel' });
      windows(k, -0.4, 0.58, 0.12, 1.5, 0.28, true);
      k.box(1.86, 0.14, 1.46, -0.4, 0.26, -0.6);
      // Glass flasks as tall as a truck, on the roof and beside it.
      k.ball(0.36, 0.95, 0.52, -0.6, glowing(0.7), 1, 14);
      k.tube(0.14, 0.12, 0.6, 0.95, 1.05, -0.6, { paint: GLASS, skin: 'glass', shade: 1.6 }, 10);
      k.tube(0.18, 0.18, 0.08, 0.95, 1.36, -0.6, { paint: 'trim', skin: 'plain' }, 10);
      k.tube(0.42, 0.1, 0.7, -0.7, 1.35, -0.6, { paint: 0xc05ae0, skin: 'lamp', glow: true, shade: 0.55 }, 12);
      k.tube(0.1, 0.1, 0.3, -0.7, 1.8, -0.6, { paint: GLASS, skin: 'glass', shade: 1.6 }, 10);
      pipe(k, 0.04, piping, [-0.7, 1.95, -0.6], [-0.7, 2.1, -0.6], [0.95, 2.1, -0.6], [0.95, 1.4, -0.6]);
      // Planters with test crops.
      for (const x of [-0.95, -0.3]) {
        k.box(0.5, 0.2, 0.7, x, 0.22, 0.85, { paint: 0x7a6a50, skin: 'wood' });
        for (let n = 0; n < 3; n++) k.lump(0.13, x, 0.4, 0.62 + n * 0.23, { paint: 0x5c9a3a, skin: 'leaf' }, 1.1, n);
      }
      barrels(k, 0.75, 0.75);
      vent(k, 0.15, 0.95, -0.9, 0.34);
    },
  },
  catalystVats: {
    smoke: [[-0.7, 1.1, -0.6, 0.7, 0.05], [0.7, 1.1, -0.6, 0.7, 0.05], [0, 1.1, 0.65, 0.8, 0.05]],
    base: (k) => {
      slab(k, 3, 3, { paint: 0x90958a, skin: 'concrete' });
      // Three open vats that bubble, stirred.
      for (const [x, z, r] of [[-0.7, -0.6, 0.6], [0.7, -0.6, 0.6], [0, 0.65, 0.7]] as const) {
        k.tube(r * 0.9, r, 0.85, x, 0.52, z, { skin: 'panel' }, 16);
        k.tube(r * 1.06, r * 1.06, 0.1, x, 0.95, z, { paint: 'trim', skin: 'plain' }, 16);
        k.tube(r * 0.92, r * 0.92, 0.03, x, 1.0, z, glowing(0.8), 16);
        const rig = Kit.rotor(x, z, 0.3);
        k.box(r * 1.7, 0.06, 0.1, x, 1.05, z, { paint: STEEL, skin: 'plain', rig });
        k.tube(0.06, 0.06, 0.4, x, 1.15, z, dark, 6);
        k.box(0.08, 0.08, r * 2.2, x, 1.36, z, steel);
        k.box(0.24, 0.2, 0.24, x, 1.46, z, dark);
      }
      silo(k, 0, -1.1, 0.24, 1.9, { paint: PLASTER });
      pipe(k, 0.05, piping, [0, 1.6, -0.85], [-0.5, 1.6, -0.7], [-0.6, 1.1, -0.65]);
      pipe(k, 0.05, piping, [0, 1.6, -0.85], [0.5, 1.6, -0.7], [0.6, 1.1, -0.65]);
      barrels(k, -1.2, 1.0);
    },
  },
  deconBay: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x90958a, skin: 'concrete' });
      k.box(2.0, 0.04, 1.9, 0, 0.14, 0.2, { paint: 0x5f7a72, skin: 'grate' });
      // Arches that spray whoever drives through.
      for (const x of [-0.7, 0.1, 0.9]) {
        k.both((s) => k.box(0.12, 1.4, 0.12, x, 0.78, 0.2 + s * 1.0, { paint: 'trim', skin: 'panel' }));
        k.box(0.14, 0.12, 2.14, x, 1.5, 0.2, { skin: 'plain' });
        for (const z of [-0.4, 0.2, 0.8]) k.tube(0.09, 0.03, 0.12, x, 1.4, z, { paint: 0x9fe8ff, skin: 'lamp', glow: true, fine: true }, 6);
      }
      pipe(k, 0.05, piping, [-0.7, 1.6, -0.8], [0.9, 1.6, -0.8], [1.25, 1.6, -0.9], [1.25, 1.0, -1.1]);
      silo(k, 1.2, -1.15, 0.26, 1.0, { paint: PLASTER });
      hall(k, 1.9, 0.6, 0.5, -0.4, -1.15, { paint: PLASTER });
      windows(k, -0.4, 0.4, -0.88, 1.5, 0.18, true);
      barrels(k, -1.3, 1.15);
    },
  },
  corrosionPlumeLauncher: {
    base: (k) => {
      slab(k, 4, 4, { paint: 0x90958a, skin: 'concrete' });
      k.tube(1.35, 1.1, 0.5, 0, 0.35, 0, { skin: 'panel' }, 14);
      k.tube(1.12, 1.12, 0.1, 0, 0.64, 0, trim, 14);
      // A rocket full of acid in its cradle.
      k.tube(0.42, 0.42, 1.7, 0, 1.6, 0, { paint: PLASTER, skin: 'panel' }, 14);
      k.tube(0.44, 0.44, 0.5, 0, 1.75, 0, glowing(0.8), 14);
      k.tube(0.42, 0.05, 0.8, 0, 2.85, 0, { paint: 'trim', skin: 'plain' }, 14);
      for (let n = 0; n < 4; n++) k.at(0, 0, 0, () => k.block(0.5, 0.6, 0.06, 0.16, 0.06, -0.16, 0.6, 1.0, 0, { paint: 'trim', skin: 'plain' }), (n * PI) / 2 + PI / 4);
      mast(k, -1.1, -0.4, 0.5, 2.9, 0.1, { skin: 'plain' });
      k.box(0.7, 0.08, 0.14, -0.7, 2.3, -0.3, { paint: HAZARD, skin: 'hazard' });
      // Tanks that feed it.
      for (const [x, z] of [[1.4, -1.3], [1.4, 1.3], [-1.4, 1.3]] as const) {
        silo(k, x, z, 0.36, 1.1);
        pipe(k, 0.06, piping, [x * 0.86, 0.6, z * 0.8], [x * 0.6, 0.6, z * 0.5], [x * 0.4, 0.8, z * 0.3]);
      }
      flood(k, -1.75, -1.75, 1.6);
      flood(k, 1.75, 0, 1.6);
    },
  },
};

const FIRST_AID = 0x1f9d57;
const PLASTER_WHITE = 0xe9e8e1;

/** A cross as on a first-aid box, lying flat (or upright, facing the player) with its middle at (x, y, z). */
function cross(k: Kit, x: number, y: number, z: number, size: number, look: Look, upright = false): void {
  const thick = 0.03;
  for (const [a, b] of [[size, size * 0.34], [size * 0.34, size]] as const) {
    if (upright) k.box(a, b, thick, x, y, z, look);
    else k.box(a, thick, b, x, y, z, look);
  }
}

/**
 * The tech buildings that stand on the map and belong to no faction. 'body' is a neutral stone
 * colour and 'trim' the colour of whoever holds them, grey while nobody does; then their lights
 * are off and nothing moves.
 */
const TECH: Record<string, BuildingModel> = {
  oilDerrick: {
    smoke: [[0.72, 1.3, -0.62, 0.22, 0.55]],
    base: (k) => {
      slab(k, 2, 2);
      // The derrick over the well, with its crown wheel, a platform and a ladder.
      const [mx, mz] = [-0.38, -0.36];
      mast(k, mx, mz, 1.0, 2.9, 0.12, { paint: 0xa6532e, skin: 'plain', scale: 2 });
      k.box(1.2, 0.06, 1.2, mx, 0.62, mz, { paint: STEEL, skin: 'grate', scale: 2 });
      k.both((s) => {
        k.box(1.2, 0.09, 0.05, mx, 0.6, mz + s * 0.6, trim);
        k.box(0.05, 0.09, 1.2, mx + s * 0.6, 0.6, mz, trim);
        k.rod([mx - 0.58, 0.88, mz + s * 0.58], [mx + 0.58, 0.88, mz + s * 0.58], 0.014, fine(steelPlain));
        k.rod([mx + s * 0.58, 0.88, mz - 0.58], [mx + s * 0.58, 0.88, mz + 0.58], 0.014, fine(steelPlain));
        k.both((t) => k.rod([mx + s * 0.58, 0.62, mz + t * 0.58], [mx + s * 0.58, 0.9, mz + t * 0.58], 0.014, fine(steelPlain)));
        k.rod([mx + s * 0.055, 0.65, mz + 0.42], [mx + s * 0.055, 2.7, mz + 0.18], 0.013, fine(steelPlain));
        k.tube(0.07, 0.07, 0.05, mx, 3.08, mz + s * 0.07, { paint: DARK, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }, 12);
      });
      for (let q = 0; q < 14; q++) k.box(0.11, 0.014, 0.014, mx, 0.75 + q * 0.14, mz + 0.41 - q * 0.0164, tiny(steelPlain));
      k.box(0.5, 0.05, 0.5, mx, 2.98, mz, dark);
      k.box(0.44, 0.16, 0.44, mx, 2.86, mz, { paint: 'trim', skin: 'panel' });
      k.rod([mx, 2.98, mz], [mx, 0.4, mz], 0.022, { paint: BLACK, skin: 'plain' });
      k.box(0.16, 0.24, 0.16, mx, 1.7, mz, { paint: HAZARD, skin: 'hazard', scale: 3 });
      k.tube(0.1, 0.1, 0.36, mx, 0.3, mz, fine({ paint: 0xc8402c, skin: 'plain' }), 10);
      k.box(0.06, 0.07, 0.06, mx, 3.2, mz, { paint: 0xff4a2a, skin: 'lamp', glow: true });
      flag(k, mx + 0.24, 2.95, mz, 0.62);
      // The pump: a beam that nods on its trestle, its horse's head over the well, a crank and an engine behind.
      const [px, py, pz] = [0.1, 0.98, 0.6];
      k.both((s) => {
        k.rod([px - 0.24, 0.12, pz + s * 0.13], [px, py, pz + s * 0.05], 0.03, dark);
        k.rod([px + 0.24, 0.12, pz + s * 0.13], [px, py, pz + s * 0.05], 0.03, dark);
      });
      const nod = { rig: Kit.nod(px, py, 0.32) };
      k.box(1.22, 0.1, 0.1, px - 0.02, py + 0.05, pz, { paint: 'trim', skin: 'panel', ...nod });
      k.block(0.16, 0.44, 0.13, 0.1, 0.12, 0.04, px - 0.68, py - 0.02, pz, { paint: HAZARD, skin: 'plain', ...nod });
      k.box(0.2, 0.2, 0.22, px + 0.56, py + 0.02, pz, { paint: DARK, skin: 'panel', ...nod });
      k.rod([px - 0.75, py - 0.15, pz], [px - 0.75, 0.42, pz], 0.014, { paint: BLACK, skin: 'plain', ...nod });
      k.tube(0.05, 0.05, 0.32, px - 0.75, 0.26, pz, { paint: 0xc8402c, skin: 'plain' }, 8);
      k.box(0.18, 0.05, 0.18, px - 0.75, 0.36, pz, fine(steelPlain));
      k.box(0.34, 0.3, 0.24, px + 0.56, 0.27, pz, { paint: 'body', skin: 'vent', scale: 2.4 });
      k.tube(0.16, 0.16, 0.05, px + 0.5, 0.42, pz + 0.17, { paint: DARK, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }, 12);
      k.rod([px + 0.5, 0.42, pz + 0.17], [px + 0.55, py - 0.02, pz + 0.13], 0.018, fine(steelPlain));
      // Two tanks of oil with a pipe from the well, the engine house and its flare.
      silo(k, 0.62, -0.05, 0.25, 0.62, { paint: 'body', skin: 'panel' });
      k.box(0.44, 0.42, 0.42, 0.66, 0.32, -0.66, { paint: 'body', skin: 'ribs', scale: 2 });
      k.box(0.5, 0.05, 0.48, 0.66, 0.55, -0.66, trim);
      k.tube(0.035, 0.035, 0.78, 0.72, 0.88, -0.62, { paint: DARK, skin: 'plain' }, 8);
      pipe(k, 0.035, { paint: 0x2b2d30, skin: 'plain' }, [px - 0.7, 0.2, pz], [-0.02, 0.2, 0.3], [0.38, 0.2, -0.02]);
      barrels(k, -0.72, 0.42, 0x2b3a30);
    },
  },
  techHospital: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0xb7b8b2, skin: 'concrete' });
      const white: Look = { paint: PLASTER_WHITE, skin: 'panel', scale: 0.9 };
      // Two wings: a tall one with the wards, a low one with the entrance.
      hall(k, 1.5, 1.62, 1.6, -0.6, -0.55, white, { paint: 0xd6d6cf, skin: 'concrete' });
      hall(k, 1.24, 0.84, 1.5, 0.75, -0.55, white, trim);
      for (const y of [0.5, 0.95, 1.38]) windows(k, -0.6, y, 0.255, 1.26, 0.22, true);
      for (const y of [0.5, 0.95, 1.38]) k.box(0.03, 0.2, 1.2, -1.355, y, -0.55, { paint: GLASS, skin: 'glass', scale: 0.8 });
      k.box(1.56, 0.09, 1.66, -0.6, 1.17, -0.55, trim);
      k.box(1.56, 0.09, 1.66, -0.6, 0.73, -0.55, trim);
      // The landing place on the roof, with the cross to be seen from the air.
      k.tube(0.56, 0.6, 0.2, -0.6, 1.76, -0.55, { paint: DARK, skin: 'vent', scale: 2 }, 22);
      k.tube(0.7, 0.7, 0.05, -0.6, 1.87, -0.55, { paint: FIRST_AID, skin: 'concrete' }, 22);
      k.ring(0.665, 0.022, -0.6, 1.9, -0.55, { paint: 0xf4f4ee, skin: 'plain' }, 22);
      cross(k, -0.6, 1.9, -0.55, 0.86, { paint: 0xfaf9f4, skin: 'plain' });
      for (let q = 0; q < 4; q++) k.box(0.05, 0.04, 0.05, -0.6 + Math.cos(q * (PI / 2) + PI / 4) * 0.63, 1.905, -0.55 + Math.sin(q * (PI / 2) + PI / 4) * 0.63, fine({ paint: 0x5dff7a, skin: 'lamp', glow: true }));
      // The entrance: glass doors below a canopy, a lit cross above it.
      k.box(0.62, 0.52, 0.04, 0.75, 0.38, 0.215, { paint: 0xbfe6ea, skin: 'lamp', glow: true, shade: 0.55 });
      for (const x of [-0.31, 0, 0.31]) k.box(0.03, 0.54, 0.07, 0.75 + x, 0.38, 0.22, { paint: DARK, skin: 'plain' });
      k.box(1.02, 0.07, 0.66, 0.75, 0.74, 0.5, trim);
      k.both((s) => k.tube(0.03, 0.03, 0.62, 0.75 + s * 0.45, 0.42, 0.78, steel, 7));
      k.box(0.44, 0.44, 0.05, 0.75, 1.06, 0.22, { paint: 0xf4f4ee, skin: 'plain' });
      cross(k, 0.75, 1.06, 0.25, 0.34, { paint: 0x2ce07c, skin: 'lamp', glow: true }, true);
      // An ambulance at the kerb.
      k.at(-0.5, 0.12, 0.98, () => {
        k.box(0.78, 0.36, 0.4, -0.1, 0.32, 0, { paint: 0xf6f5ef, skin: 'panel', scale: 2 });
        k.block(0.3, 0.3, 0.39, 0.18, 0.36, -0.06, 0.42, 0.29, 0, { paint: 0xf6f5ef, skin: 'panel', scale: 2 });
        k.block(0.12, 0.14, 0.34, 0.05, 0.32, -0.04, 0.49, 0.36, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
        k.box(1.05, 0.07, 0.41, 0.03, 0.26, 0, { paint: FIRST_AID, skin: 'plain' });
        k.box(0.1, 0.05, 0.34, 0.2, 0.52, 0, { paint: 0x5aa9ff, skin: 'lamp', glow: true });
        k.both((s) => {
          cross(k, -0.18, 0.4, s * 0.205, 0.17, { paint: FIRST_AID, skin: 'plain' }, true);
          for (const x of [-0.32, 0.34]) k.wheel(0.1, 0.08, x, s * 0.17);
        });
      });
      k.box(1.2, 0.012, 0.5, -0.5, 0.128, 0.98, fine({ paint: HAZARD, skin: 'plain', shade: 0.85 }));
      // Oxygen bottles, air units, a bench of green, a flag.
      silo(k, 1.18, 0.52, 0.13, 0.62, { paint: 0xdfe8ea, skin: 'plain' });
      vent(k, 1.05, 0.9, -0.95, 0.34);
      vent(k, 0.55, 0.9, -1.0, 0.28);
      fan(k, 0.62, 0.88, -0.45, 0.16, 1.2);
      for (const [n, x] of [0.35, 0.72, 1.1].entries()) k.lump(0.13, x, 0.22, 1.22, { paint: n % 2 ? 0x5b7a3c : 0x6c8a44, skin: 'cloth', scale: 3 }, 0.8, n + 2);
      k.box(1.06, 0.1, 0.24, 0.73, 0.16, 1.22, { paint: 0x8a6a48, skin: 'wood', scale: 2 });
      flag(k, -1.22, 1.7, 0.12, 0.95);
      flood(k, 1.32, -1.32, 1.4);
    },
  },
  techOutpost: {
    base: (k) => {
      slab(k, 3, 3, { paint: 0x8f8d86, skin: 'concrete' });
      // The workshop: a wide shed with its doors open, and the control room on its flank.
      shed(k, 1.7, 1.0, 1.25, -0.5, -0.72, 0.42, { paint: 'body', skin: 'ribs', scale: 1.4 });
      door(k, -0.5, -0.08, 1.05, 0.72);
      hall(k, 0.86, 1.45, 0.95, 0.88, -0.86, { paint: 'body', skin: 'panel' }, trim);
      windows(k, 0.88, 1.16, -0.375, 0.7, 0.26, true);
      k.box(0.9, 0.1, 0.99, 0.88, 0.86, -0.86, trim);
      k.box(0.26, 0.5, 0.04, 0.88, 0.37, -0.37, dark);
      // The dish that looks far over the land, on a mast of its own.
      mast(k, 0.88, -0.86, 0.46, 0.95, 1.5, { paint: STEEL, skin: 'plain' });
      dish(k, 0.88, 2.42, -0.86, 0.44, 0.1);
      k.box(0.05, 0.06, 0.05, 1.22, 1.62, -0.5, { paint: 0xff4a2a, skin: 'lamp', glow: true });
      // The repair bay: a marked floor, a lifting frame over it with hook and chain.
      k.box(1.75, 0.02, 1.15, -0.45, 0.13, 0.78, { paint: HAZARD, skin: 'hazard', scale: 0.7 });
      k.box(1.5, 0.03, 0.92, -0.45, 0.135, 0.78, { paint: 0x6d6f70, skin: 'grate' });
      k.both((s) => {
        k.both((t) => k.rod([-0.45 + s * 0.95, 0.12, 0.78 + t * 0.4], [-0.45 + s * 0.85, 1.5, 0.78 + t * 0.06], 0.045, { paint: HAZARD, skin: 'plain' }));
        k.box(0.2, 0.08, 0.94, -0.45 + s * 0.95, 0.16, 0.78, dark);
      });
      k.box(1.9, 0.17, 0.15, -0.45, 1.55, 0.78, { paint: 'trim', skin: 'panel' });
      k.box(0.24, 0.16, 0.26, -0.62, 1.42, 0.78, dark);
      k.rod([-0.62, 1.36, 0.78], [-0.62, 0.82, 0.78], 0.014, { paint: BLACK, skin: 'plain' });
      k.ring(0.05, 0.016, -0.62, 0.78, 0.78, { paint: HAZARD, skin: 'plain', turn: [PI / 2, 0, 0] }, 9);
      // What is being mended: a tank's turret on a stand.
      k.box(0.5, 0.14, 0.42, -0.62, 0.22, 0.78, { paint: 0x7a5f3c, skin: 'wood', scale: 4 });
      k.block(0.52, 0.2, 0.44, 0.34, 0.3, -0.03, -0.62, 0.4, 0.78, { paint: 0x6c7358, skin: 'panel', scale: 2 });
      k.pipe(0.036, 0.03, 0.5, -0.16, 0.41, 0.78, { paint: DARK, skin: 'plain' }, 9);
      // The sign over the door: a cog. Tools, tyres, drums and a crate about the yard.
      gear(k, 0.17, -0.5, 1.12, -0.02);
      k.box(0.6, 0.42, 0.2, 0.82, 0.33, 0.12, { paint: 0xb83a2a, skin: 'panel', scale: 2 });
      for (const y of [0.24, 0.34, 0.44]) k.box(0.52, 0.012, 0.02, 0.82, y, 0.225, fine(steelPlain));
      for (let n = 0; n < 4; n++) k.tube(0.19, 0.19, 0.12, 1.2, 0.19 + n * 0.13, 0.62, { paint: BLACK, skin: 'track', scale: 2 }, 12);
      barrels(k, 0.8, 1.12);
      flag(k, -1.32, 0.12, -1.32, 1.9);
      flood(k, 1.32, 1.3, 1.5);
      vent(k, 0.62, 1.5, -1.15, 0.26);
    },
  },
};

export const BUILDING_MODELS: Record<string, BuildingModel> = { ...CIVIL, ...MECHANICAL, ...ELECTRICAL, ...CHEMICAL, ...TECH };

/** Poles and planks round a building `w` by `d` tiles that is going up, one tile high; they are stacked as high as it has got. */
export function scaffold(k: Kit, w: number, d: number): void {
  const pole: Look = { paint: 0xb9a67a, skin: 'plain' };
  const [a, b] = [w / 2 - 0.1, d / 2 - 0.1];
  const across = Math.max(1, Math.round(w));
  const deep = Math.max(1, Math.round(d));
  for (let n = 0; n <= across; n++) k.both((s) => k.box(0.05, 1, 0.05, -a + (n * 2 * a) / across, 0.5, s * b, pole));
  for (let n = 1; n < deep; n++) k.both((s) => k.box(0.05, 1, 0.05, s * a, 0.5, -b + (n * 2 * b) / deep, pole));
  k.both((s) => {
    k.box(a * 2 + 0.1, 0.04, 0.22, 0, 0.98, s * b, { paint: 0xa98455, skin: 'wood' });
    k.box(0.22, 0.04, b * 2 + 0.1, s * a, 0.98, 0, { paint: 0xa98455, skin: 'wood' });
    k.box(a * 2, 0.03, 0.03, 0, 0.5, s * b, pole);
    k.box(0.03, 0.03, b * 2, s * a, 0.5, 0, pole);
  });
}
