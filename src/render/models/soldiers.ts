import { BLACK, BRASS, COPPER, DARK, HAZARD, KNEE, Kit, SKINTONE, STEEL, type Look, type Paint } from '../kit';

/**
 * The soldiers of the four factions, each dressed and equipped as an engineer of that field.
 * A body is put together from soft limbs with joints at hip and knee; the uniform, the headgear,
 * what hangs on belt and back, and the weapon make the trade. They face +x; +z is their right.
 */

const PI = Math.PI;
type Spot = readonly [number, number, number];

const SPARK = 0x7fdcff;
const ACID = 0xb6f23a;
/** Acid behind glass. */
const LIQUID: Look = { paint: 0xa2e02c, skin: 'glass', scale: 0.8, shade: 1.15 };
const TAPE: Look = { paint: 0xdfe6e6, skin: 'tape', scale: 4 };
const GLOVE_ORANGE = 0xd9642a;
const LEATHER: Look = { paint: 0x7a5232, skin: 'leather', scale: 3 };
const WEB: Look = { paint: 0x2f3236, skin: 'webbing', scale: 3 };
const GUNMETAL: Look = { paint: 0x33363b, skin: 'plain', scale: 2 };
const STEELY: Look = { paint: STEEL, skin: 'plain', scale: 2 };
const BRASSY: Look = { paint: BRASS, skin: 'plain', scale: 2 };
const FLESH: Look = { paint: SKINTONE, skin: 'flesh', scale: 2 };

const HIP = 0.48;
const cloth = (paint: Paint, shade = 1): Look => ({ paint, shade, skin: 'cloth', scale: 2.4 });
const tiny = (look: Look): Look => ({ ...look, tiny: true });
const fine = (look: Look): Look => ({ ...look, fine: true });

interface Body {
  /** What legs, chest and arms are dressed in. */
  legs: Look;
  chest: Look;
  sleeves: Look;
  /** Bare from the elbow. */
  bare?: boolean;
  gloves?: Look;
  boots?: Look;
  /** How broad: 1 is usual. */
  bulk?: number;
  /** Bands of reflective tape round shins and arms. */
  taped?: boolean;
  /** Knee pads. */
  pads?: Look;
  /** Where the hands are; the usual hold is on a long weapon in front of the chest. */
  right?: Spot;
  left?: Spot;
  /** Arms hang and swing, with fists: both, or only the one on this side (1 right, -1 left). */
  swinging?: boolean | 1 | -1;
}

/** Everything from the hips up moves with the step. */
function above(k: Kit, make: () => void): void {
  k.rigged(Kit.torso(HIP), make);
}

/** A band round a limb from a to b, at a share `t` of the way. */
function band(k: Kit, a: Spot, b: Spot, t: number, r: number, wide: number, look: Look): void {
  const at = (q: number): Spot => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  k.rod(at(t - wide / long / 2), at(t + wide / long / 2), r, look);
}

/** A body without a head, standing with one foot a little forward. */
function body(k: Kit, { legs, chest, sleeves, bare, gloves = FLESH, boots = { paint: 0x2a221c, skin: 'leather', scale: 3 }, bulk = 1, taped, pads, right = [0.17, 0.6, 0.07], left = [0.35, 0.615, 0.01], swinging }: Body): void {
  const w = bulk;
  const knee = HIP * KNEE;
  k.both((s) => {
    const side = s > 0 ? 0 : 1;
    const z = 0.082 * w * s;
    const out = z * 1.18;
    k.rigged(Kit.thigh(0, HIP, side), () => {
      k.limb([0, HIP - 0.02, z], [0.012, knee, out], 0.076 * w, 0.056 * w, legs, 9);
      // A pocket on the thigh.
      k.box(0.075, 0.085, 0.02, 0.0, HIP - 0.13, out + s * 0.058 * w, tiny({ ...legs, shade: (legs.shade ?? 1) * 0.86 }));
    });
    k.rigged(Kit.shin(0, HIP, side), () => {
      k.limb([0.012, knee, out], [-0.012, 0.11, out], 0.057 * w, 0.044 * w, legs, 9);
      if (pads) k.block(0.035, 0.085, 0.075 * w, 0.03, 0.06 * w, 0, 0.062 * w, knee, out, fine(pads));
      if (taped) band(k, [0.012, knee, out], [-0.012, 0.11, out], 0.5, 0.058 * w, 0.028, fine(TAPE));
      // A boot: shaft, foot with a round toe, and sole.
      k.tube(0.055 * w, 0.064 * w, 0.1, -0.012, 0.13, out, boots, 9);
      k.tube(0.067 * w, 0.067 * w, 0.018, -0.012, 0.176, out, tiny({ ...boots, shade: (boots.shade ?? 1) * 0.75 }), 9);
      k.loft([[0, 0.088, 0.047], [0.03, 0.088, 0.05], [0.062, 0.066, 0.043, -0.012], [0.09, 0.044, 0.038, -0.03]].map(([y, a, b, on = 0]) => [y!, a! * w, b! * w, on]), 0.026, 0.012, out, boots, 9);
      k.loft([[0, 0.092 * w, 0.05 * w], [0.02, 0.092 * w, 0.05 * w]], 0.026, 0, out, fine({ paint: BLACK, skin: 'plain' }), 9);
    });
  });
  above(k, () => {
    // Hips, waist, chest and shoulders in one soft shape.
    k.loft([[0.43, 0.075, 0.115], [0.48, 0.09, 0.132], [0.54, 0.082, 0.12], [0.6, 0.088, 0.13], [0.69, 0.102, 0.158, 0.006], [0.76, 0.092, 0.166], [0.8, 0.068, 0.13, -0.004], [0.83, 0.04, 0.055, -0.004]].map(([y, a, b, on = 0]) => [y!, a! * w, b! * w, on]), 0, 0, 0, chest, 14);
    k.tube(0.042 * w, 0.04 * w, 0.06, 0, 0.845, 0, bare || !gloves ? FLESH : chest, 8);
  });
  const arm = (s: 1 | -1): void => {
    const hangs = swinging === true || swinging === s;
    const shoulder: Spot = [0, 0.765, 0.172 * w * s];
    const hand: Spot = hangs ? [0.075 * w, 0.42, 0.25 * w * s] : s > 0 ? right : left;
    const elbow: Spot = hangs ? [-0.01, 0.59, 0.255 * w * s] : s > 0 ? [-0.035, 0.6, 0.235 * w] : [0.13, 0.565, -0.205 * w];
    const build = (): void => {
      k.limb(shoulder, elbow, 0.057 * w, 0.045 * w, sleeves, 8);
      const wrist: Spot = [elbow[0] + (hand[0] - elbow[0]) * 0.82, elbow[1] + (hand[1] - elbow[1]) * 0.82, elbow[2] + (hand[2] - elbow[2]) * 0.82];
      k.limb(elbow, wrist, 0.045 * w, 0.034 * w, bare ? FLESH : sleeves, 8);
      if (bare) band(k, shoulder, elbow, 0.92, 0.054 * w, 0.04, tiny(sleeves));
      if (taped) band(k, shoulder, elbow, 0.55, 0.055 * w, 0.03, fine(TAPE));
      // A hand: palm, bent fingers and a thumb.
      k.limb(wrist, hand, 0.034 * w, 0.037 * w, gloves, 7);
      k.box(0.045 * w, 0.03 * w, 0.055 * w, hand[0] + 0.02, hand[1] + 0.018, hand[2] - s * 0.012, tiny(gloves));
      k.limb([hand[0] - 0.005, hand[1] + 0.02, hand[2] - s * 0.02], [hand[0] + 0.03, hand[1] + 0.035, hand[2] - s * 0.03], 0.012, 0.01, tiny(gloves), 5);
    };
    if (hangs) k.rigged(Kit.arm(0, 0.765, s > 0 ? 1 : 0, 0.42), build);
    else above(k, build);
  };
  k.both(arm);
}

/** Where heads are. */
const HEAD_Y = 0.925;

/** A face with nose, ears, eyes and hair. */
function face(k: Kit, hair = 0x3a2a1e, tone = SKINTONE): void {
  const skin: Look = { ...FLESH, paint: tone };
  k.loft([[-0.082, 0.032, 0.03, 0.016], [-0.06, 0.056, 0.046, 0.006], [-0.02, 0.068, 0.058], [0.025, 0.071, 0.061], [0.062, 0.06, 0.052, -0.004], [0.086, 0.032, 0.03, -0.006]], 0, HEAD_Y, 0, skin, 12);
  k.block(0.026, 0.034, 0.018, 0.012, 0.014, -0.006, 0.072, HEAD_Y - 0.012, 0, tiny(skin));
  k.both((s) => {
    k.ball(0.016, -0.002, HEAD_Y - 0.008, s * 0.061, tiny(skin), 1.4, 5);
    k.box(0.01, 0.01, 0.02, 0.068, HEAD_Y + 0.012, s * 0.025, tiny({ paint: 0x20201f, skin: 'plain' }));
    k.box(0.012, 0.007, 0.028, 0.07, HEAD_Y + 0.027, s * 0.025, tiny({ paint: hair, skin: 'plain' }));
  });
  k.box(0.01, 0.007, 0.034, 0.062, HEAD_Y - 0.044, 0, tiny({ paint: 0x8a5a48, skin: 'plain' }));
  // Hair below the hat, round the back.
  k.loft([[-0.045, 0.04, 0.045, -0.026], [-0.01, 0.06, 0.061, -0.016], [0.045, 0.066, 0.064, -0.008], [0.08, 0.04, 0.04, -0.008]], -0.006, HEAD_Y, 0, fine({ paint: hair, skin: 'cloth', scale: 6 }), 10);
}

/** A hard hat: shell with three ridges, a peak in front, a headband and a lamp if asked for. */
function hardHat(k: Kit, look: Look, lamp = false): void {
  const y = HEAD_Y + 0.03;
  k.loft([[0, 0.093, 0.082], [0.012, 0.094, 0.083], [0.045, 0.084, 0.075], [0.075, 0.058, 0.054], [0.09, 0.028, 0.028]], -0.002, y, 0, look, 14);
  // The brim, longer in front.
  k.loft([[-0.006, 0.098, 0.088, 0.004], [0.004, 0.118, 0.1, 0.014], [0.011, 0.094, 0.084, 0.004]], 0, y, 0, look, 14);
  for (const z of [-0.024, 0, 0.024]) k.limb([-0.066, y + 0.052, z], [0.06, y + 0.056, z], 0.0085, 0.0085, tiny({ ...look, shade: (look.shade ?? 1) * 1.08 }), 5);
  k.limb([-0.045, y + 0.082, 0], [0.04, y + 0.083, 0], 0.011, 0.011, fine({ ...look, shade: (look.shade ?? 1) * 1.08 }), 5);
  if (lamp) k.pipe(0.018, 0.021, 0.022, 0.096, y + 0.036, 0, fine({ paint: 0xfff0c0, skin: 'lamp', glow: true }), 7);
}

/** A flat pair of safety glasses. */
function glasses(k: Kit, lens = 0x9fd0e6): void {
  k.box(0.014, 0.026, 0.108, 0.076, HEAD_Y + 0.012, 0, fine({ paint: lens, skin: 'glass', scale: 'fit' }));
  k.both((s) => k.box(0.075, 0.008, 0.006, 0.038, HEAD_Y + 0.016, s * 0.064, tiny({ paint: BLACK, skin: 'plain' })));
}

/** Ear defenders on a hat. */
function earMuffs(k: Kit, paint: number): void {
  k.both((s) => {
    k.pipe(0.034, 0.03, 0.034, 0, HEAD_Y - 0.004, s * 0.078, fine({ paint, skin: 'plain', turn: [0, (-s * PI) / 2, 0] }), 9);
    k.rod([0, HEAD_Y + 0.01, s * 0.09], [0, HEAD_Y + 0.07, s * 0.084], 0.007, tiny(GUNMETAL));
  });
}

/** A respirator over nose and mouth with two filters; `full` covers the whole face with a window. */
function respirator(k: Kit, filter: Paint, full: boolean, rubber: Paint = 0x24262a): void {
  const mask: Look = { paint: rubber, skin: 'plain', scale: 2 };
  if (full) {
    k.loft([[-0.078, 0.05, 0.044, 0.014], [-0.04, 0.078, 0.062, 0.008], [0.02, 0.083, 0.068, 0.004], [0.062, 0.07, 0.06]], 0, HEAD_Y, 0, mask, 12);
    k.loft([[-0.022, 0.05, 0.055, 0.04], [0.006, 0.054, 0.06, 0.041], [0.036, 0.047, 0.054, 0.038]], 0, HEAD_Y, 0, { paint: 0x8fd6e0, skin: 'glass', scale: 'fit' }, 12);
  } else k.loft([[-0.07, 0.03, 0.03, 0.04], [-0.035, 0.042, 0.042, 0.044], [0.0, 0.026, 0.026, 0.046]], 0, HEAD_Y, 0, mask, 10);
  k.pipe(0.02, 0.022, 0.03, 0.098, HEAD_Y - 0.05, 0, fine(STEELY), 8);
  k.both((s) => {
    k.pipe(0.031, 0.034, 0.03, 0.078, HEAD_Y - 0.054, s * 0.058, { paint: filter, skin: 'plain', turn: [0, -s * 0.75, -0.25] }, 9);
    k.pipe(0.026, 0.026, 0.008, 0.091, HEAD_Y - 0.058, s * 0.07, tiny({ paint: BLACK, skin: 'vent', scale: 10, turn: [0, -s * 0.75, -0.25] }), 9);
  });
}

/** A hood over head and neck, open in front. */
function hood(k: Kit, look: Look, big = 1): void {
  k.loft([[-0.12, 0.078, 0.1, -0.006], [-0.08, 0.072, 0.076, -0.01], [-0.02, 0.088, 0.084, -0.012], [0.045, 0.092, 0.084, -0.012], [0.09, 0.066, 0.06, -0.016], [0.108, 0.03, 0.03, -0.02]].map(([y, a, b, on]) => [y! * big, a! * big, b! * big, on!]), 0, HEAD_Y, 0, look, 12);
}

/** A belt with a buckle and pouches at the given angles (radians round the waist). */
function belt(k: Kit, w: number, look: Look, pouches: readonly number[], pouch: Look = look): void {
  k.loft([[-0.02, 0.09 * w, 0.129 * w], [0.02, 0.09 * w, 0.129 * w]], 0, 0.515, 0, look, 14);
  k.box(0.012, 0.034, 0.045, 0.092 * w, 0.515, 0, tiny(BRASSY));
  for (const a of pouches) {
    const [x, z] = [Math.cos(a) * 0.1 * w, Math.sin(a) * 0.142 * w];
    k.box(0.04, 0.07, 0.056, x, 0.495, z, fine({ ...pouch, turn: [0, -a, 0] }));
    k.box(0.046, 0.022, 0.06, x, 0.525, z, tiny({ ...pouch, shade: 0.8, turn: [0, -a, 0] }));
  }
}

/** A vest over the chest, open in front if `open`, with bands of reflective tape. */
function vest(k: Kit, look: Look, w = 1, taped = true): void {
  k.loft([[0.545, 0.094, 0.134], [0.6, 0.1, 0.143], [0.69, 0.114, 0.168, 0.006], [0.76, 0.104, 0.174], [0.808, 0.076, 0.137, -0.004], [0.826, 0.052, 0.08, -0.004]].map(([y, a, b, on = 0]) => [y!, a! * w, b! * w, on]), 0, 0, 0, look, 14);
  k.box(0.008, 0.2, 0.01, 0.113 * w, 0.655, 0, tiny({ paint: BLACK, skin: 'plain' }));
  if (!taped) return;
  for (const y of [0.592, 0.665]) {
    const [a, b] = y < 0.62 ? [0.104, 0.147] : [0.1165, 0.1685];
    k.loft([[-0.014, a * w, b * w, 0.003], [0.014, (a + 0.002) * w, (b + 0.002) * w, 0.004]], 0, y, 0, TAPE, 14);
  }
  // Braces over the shoulders.
  k.both((s) => {
    k.limb([0.104 * w, 0.69, s * 0.075 * w], [0.05 * w, 0.822, s * 0.075 * w], 0.012, 0.012, fine(TAPE), 4);
    k.limb([-0.1 * w, 0.69, s * 0.075 * w], [-0.06 * w, 0.822, s * 0.075 * w], 0.012, 0.012, fine(TAPE), 4);
  });
}

/** A hose or cable bending softly through the given spots. */
function hose(k: Kit, r: number, look: Look, ...spots: readonly Spot[]): void {
  const at = (n: number): Spot => spots[Math.max(0, Math.min(spots.length - 1, n))]!;
  const steps = k.full ? 3 : 1;
  let from = spots[0]!;
  for (let n = 0; n + 1 < spots.length; n++) {
    const [a, b, c, d] = [at(n - 1), at(n), at(n + 1), at(n + 2)];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mix = (q: 0 | 1 | 2): number => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      const to: Spot = [mix(0), mix(1), mix(2)];
      k.rod(from, to, r, look, 6);
      from = to;
    }
  }
}

/** A round dial with a white face. */
function dial(k: Kit, x: number, y: number, z: number, r: number, turn: readonly [number, number, number] = [0, 0, 0]): void {
  k.pipe(r, r, 0.014, x, y, z, fine({ ...BRASSY, turn }), 9);
  k.pipe(r * 0.78, r * 0.78, 0.018, x, y, z, tiny({ paint: 0xf4f0e2, skin: 'plain', turn }), 9);
}

/** A radio with an aerial on the left shoulder strap. */
function radio(k: Kit, w = 1): void {
  k.box(0.03, 0.066, 0.036, 0.098 * w, 0.735, -0.085 * w, tiny(GUNMETAL));
  k.rod([0.098 * w, 0.76, -0.095 * w], [0.094 * w, 0.85, -0.1 * w], 0.004, tiny({ paint: BLACK, skin: 'plain' }));
}

/** The usual frame of a long weapon: stock, body, grip and barrel along +x at height y. */
function carbine(k: Kit, long: number, paint: Paint, accent: Paint, y = 0.635, z = 0.045): void {
  const main: Look = { paint, skin: 'plain', scale: 2 };
  k.box(0.17, 0.052, 0.036, 0.215, y, z, main);
  k.box(0.1, 0.034, 0.03, 0.08, y - 0.006, z, { paint: accent, skin: 'plain' });
  k.box(0.022, 0.062, 0.034, 0.028, y - 0.014, z, fine({ paint: BLACK, skin: 'plain' }));
  k.box(0.026, 0.062, 0.026, 0.168, y - 0.05, z, fine({ ...main, turn: [0, 0, -0.3] }));
  k.box(0.034, 0.085, 0.026, 0.25, y - 0.062, z, fine({ paint: accent, skin: 'plain', turn: [0, 0, 0.14] }));
  k.box(0.13, 0.04, 0.04, 0.355, y, z, { paint: accent, skin: 'vent', scale: 6 });
  k.pipe(0.011, 0.011, long, 0.4 + long / 2, y + 0.004, z, GUNMETAL, 6);
  k.pipe(0.017, 0.017, 0.04, 0.4 + long, y + 0.004, z, tiny({ paint: BLACK, skin: 'plain' }), 6);
  k.box(0.09, 0.014, 0.014, 0.23, y + 0.034, z, tiny({ paint: BLACK, skin: 'plain' }));
  k.pipe(0.013, 0.013, 0.06, 0.225, y + 0.05, z, tiny(GUNMETAL), 6);
}

// ---- Civil Engineering ----

const DENIM = 0x46566f;
const KHAKI = 0x8a7a58;

/** A site engineer: hi-vis vest, hard hat, drawings on the back. */
export function hardhat(k: Kit): void {
  body(k, { legs: cloth(DENIM), chest: cloth(0x9fb0bd), sleeves: cloth(0x9fb0bd), bare: true, gloves: LEATHER, taped: true, pads: { paint: DARK, skin: 'plain' }, boots: { paint: 0xa9743a, skin: 'leather', scale: 3 } });
  above(k, () => {
    vest(k, { ...cloth('body'), shade: 1.28 });
    belt(k, 1, LEATHER, [0.75, 2.3, 3.6, -0.8]);
    // Hammer and tape measure on the belt.
    k.rod([-0.03, 0.4, 0.165], [-0.02, 0.53, 0.155], 0.009, tiny({ paint: 0xa98455, skin: 'wood' }));
    k.box(0.06, 0.026, 0.026, -0.02, 0.535, 0.155, tiny(STEELY));
    k.pipe(0.028, 0.028, 0.022, 0.065, 0.49, -0.14, tiny({ paint: HAZARD, skin: 'plain', turn: [0, 0.9, 0] }), 9);
    // Drawings in a tube, and two rolls sticking out of the pack.
    k.box(0.085, 0.2, 0.2, -0.145, 0.67, 0, { paint: 0x5b5344, skin: 'cloth', scale: 3 });
    k.box(0.03, 0.09, 0.14, -0.195, 0.64, 0, fine({ paint: 0x4a4438, skin: 'cloth', scale: 3 }));
    k.limb([-0.15, 0.6, 0.075], [-0.2, 0.96, 0.105], 0.031, 0.031, { paint: 0x2f5d9a, skin: 'plain' }, 8);
    k.limb([-0.2, 0.95, 0.105], [-0.206, 0.985, 0.108], 0.035, 0.035, fine({ paint: BLACK, skin: 'plain' }), 8);
    k.limb([-0.15, 0.7, -0.02], [-0.17, 0.9, -0.035], 0.02, 0.02, fine({ paint: 0xf2efe4, skin: 'plain' }), 7);
    radio(k);
    face(k);
    glasses(k);
    hardHat(k, { paint: 'trim', shade: 1.45, skin: 'plain', scale: 3 }, true);
    carbine(k, 0.13, 0x3b3e42, HAZARD);
  });
}

/** A blasting engineer: ear defenders, a crate of charges and fuse cord on the back, a timed charge in the hands. */
export function demolitionCrew(k: Kit): void {
  body(k, { legs: cloth(KHAKI, 0.9), chest: cloth(0x6a5a48), sleeves: cloth(0x6a5a48), gloves: LEATHER, taped: true, bulk: 1.06, pads: { paint: 0x2f3236, skin: 'plain' }, right: [0.22, 0.6, 0.125], left: [0.22, 0.6, -0.125] });
  above(k, () => {
    vest(k, { paint: 0xe0552a, skin: 'cloth', scale: 2.4 }, 1.06);
    belt(k, 1.06, WEB, [2.4, -2.4]);
    // The charge: sticks held by a strap, a timer with a red light, wires.
    for (const z of [-0.066, -0.022, 0.022, 0.066]) k.pipe(0.024, 0.024, 0.19, 0.27, 0.62, z, { paint: 0xc8402c, skin: 'plain', scale: 2 }, 8);
    for (const z of [-0.044, 0, 0.044]) k.pipe(0.024, 0.024, 0.19, 0.27, 0.658, z, fine({ paint: 0xb83826, skin: 'plain', scale: 2 }), 8);
    k.both((s) => k.box(0.022, 0.085, 0.19, 0.27 + s * 0.055, 0.638, 0, fine({ paint: 'body', skin: 'webbing', scale: 3 })));
    k.box(0.085, 0.034, 0.075, 0.27, 0.697, 0, { paint: 0x26282c, skin: 'plain' });
    k.box(0.05, 0.008, 0.045, 0.265, 0.717, 0.006, { paint: 0xff3a24, skin: 'lamp', glow: true });
    hose(k, 0.006, tiny({ paint: 0xe8c22a, skin: 'plain' }), [0.3, 0.71, 0.03], [0.35, 0.72, 0.05], [0.365, 0.66, 0.06]);
    hose(k, 0.006, tiny({ paint: 0x3a6ad0, skin: 'plain' }), [0.3, 0.71, -0.03], [0.35, 0.725, -0.04], [0.365, 0.66, -0.05]);
    // The crate, its lid, more sticks, and a coil of cord.
    k.box(0.15, 0.22, 0.25, -0.18, 0.68, 0, { paint: 0x9a7444, skin: 'wood', scale: 3.4 });
    k.both((s) => k.box(0.16, 0.23, 0.018, -0.18, 0.68, s * 0.08, fine(STEELY)));
    k.box(0.006, 0.1, 0.1, -0.26, 0.68, 0, fine({ paint: HAZARD, skin: 'hazard', scale: 6 }));
    for (const z of [-0.08, -0.03, 0.03, 0.08]) k.tube(0.02, 0.02, 0.11, -0.18 + (z > 0 ? 0.02 : -0.02), 0.83, z, { paint: 0xc8402c, skin: 'plain' }, 6);
    k.ring(0.062, 0.016, -0.05, 0.47, 0.17, fine({ paint: 0xe8dcc0, skin: 'webbing', scale: 6, turn: [PI / 2, 0, 0] }), 12);
    k.ring(0.05, 0.014, -0.05, 0.47, 0.185, tiny({ paint: 0xd8ccb0, skin: 'webbing', scale: 6, turn: [PI / 2, 0, 0] }), 12);
    face(k, 0x7a4a24, 0xb8835c);
    glasses(k, 0x33383c);
    hardHat(k, { paint: 'trim', shade: 1.45, skin: 'plain', scale: 3 });
    earMuffs(k, 0xc8402c);
  });
}

// ---- Mechanical Engineering ----

/** Welding goggles, pushed up on the forehead or worn over the eyes. */
function goggles(k: Kit, y: number, lens = 0x2f5a4a): void {
  k.both((s) => {
    k.pipe(0.025, 0.023, 0.032, 0.084, y, s * 0.028, { ...BRASSY }, 9);
    k.pipe(0.018, 0.018, 0.006, 0.102, y, s * 0.028, fine({ paint: lens, skin: 'glass', scale: 'fit' }), 9);
  });
  k.loft([[-0.009, 0.079, 0.07], [0.009, 0.079, 0.07]], -0.002, y, 0, fine({ paint: 0x4a3322, skin: 'leather' }), 12);
}

/** A machinist: boiler suit, leather apron, brass air tank, and a rivet gun on a hose. */
export function rivetman(k: Kit): void {
  body(k, { legs: cloth('body', 0.92), chest: cloth('body'), sleeves: cloth('body'), bare: true, gloves: { ...LEATHER, paint: 0x8f6236 }, pads: LEATHER, boots: { paint: 0x3a2a20, skin: 'leather', scale: 3 }, right: [0.17, 0.6, 0.08], left: [0.31, 0.6, 0.0] });
  // An apron over chest and thighs.
  const apron: Look = { ...LEATHER, paint: 0x6e4629 };
  above(k, () => {
    k.block(0.022, 0.2, 0.2, 0.02, 0.15, 0, 0.108, 0.665, 0, { ...apron, turn: [0, 0, 0.03] });
    k.block(0.022, 0.2, 0.25, 0.02, 0.21, 0.01, 0.108, 0.465, 0, { ...apron, turn: [0, 0, 0.06] });
    k.box(0.014, 0.05, 0.1, 0.124, 0.5, 0, fine({ ...apron, shade: 0.8 }));
    k.both((s) => k.limb([0.1, 0.755, s * 0.07], [0.0, 0.825, s * 0.075], 0.011, 0.011, fine(apron), 4));
    belt(k, 1, { ...LEATHER, paint: 0x4a3322 }, [1.9, -1.9, 2.8]);
    // Spanners in a loop on the hip.
    for (const [n, x] of [0, 0.028].entries()) {
      k.box(0.014, 0.13, 0.01, -0.02 + x, 0.445, -0.15 - n * 0.004, tiny({ ...STEELY, turn: [0.05, 0, 0.08 * n] }));
      k.ring(0.016, 0.007, -0.02 + x, 0.515, -0.15, tiny({ ...STEELY, turn: [PI / 2, 0, 0] }), 8);
    }
    // The air tank with its dial and valve; a cog badge on the chest.
    k.both((s) => {
      k.limb([-0.158, 0.565, s * 0.056], [-0.158, 0.79, s * 0.056], 0.053, 0.053, BRASSY, 10);
      k.tube(0.056, 0.056, 0.02, -0.158, 0.62, s * 0.056, fine(GUNMETAL), 10);
      k.tube(0.056, 0.056, 0.02, -0.158, 0.735, s * 0.056, fine(GUNMETAL), 10);
    });
    k.tube(0.016, 0.016, 0.06, -0.158, 0.87, 0, fine(STEELY), 7);
    k.rod([-0.158, 0.862, -0.056], [-0.158, 0.862, 0.056], 0.01, fine(STEELY));
    dial(k, -0.222, 0.7, 0, 0.032, [0, PI, 0]);
    k.tube(0.026, 0.026, 0.01, 0.124, 0.7, 0.05, tiny({ ...BRASSY, skin: 'hub', scale: 'fit', turn: [0, 0, PI / 2] }), 9);
    hose(k, 0.013, { paint: 0x1f2022, skin: 'webbing', scale: 6 }, [-0.158, 0.87, 0.02], [-0.13, 0.8, 0.13], [-0.06, 0.58, 0.2], [0.08, 0.5, 0.17], [0.19, 0.585, 0.08]);
    face(k, 0x59351c);
    goggles(k, HEAD_Y + 0.044);
    // A cap with a peak, in the owner's colour.
    k.loft([[0, 0.08, 0.074, -0.006], [0.03, 0.088, 0.082, -0.01], [0.058, 0.074, 0.07, -0.012], [0.068, 0.04, 0.04, -0.012]], 0, HEAD_Y + 0.045, 0, { ...cloth('trim'), shade: 1.1 }, 12);
    k.block(0.07, 0.012, 0.105, 0.05, 0.07, 0.01, 0.096, HEAD_Y + 0.062, 0, { ...cloth('trim'), shade: 0.85, turn: [0, 0, -0.2] });
    // The rivet gun: a fat brass cylinder, a grip, a magazine of rivets.
    k.pipe(0.036, 0.036, 0.16, 0.25, 0.655, 0.045, BRASSY, 10);
    k.pipe(0.041, 0.041, 0.03, 0.18, 0.655, 0.045, fine(GUNMETAL), 10);
    k.pipe(0.041, 0.041, 0.024, 0.31, 0.655, 0.045, fine(GUNMETAL), 10);
    k.pipe(0.024, 0.018, 0.12, 0.385, 0.655, 0.045, GUNMETAL, 8);
    k.pipe(0.026, 0.026, 0.022, 0.45, 0.655, 0.045, fine(STEELY), 8);
    k.box(0.034, 0.09, 0.028, 0.19, 0.6, 0.055, fine({ ...LEATHER, turn: [0, 0, -0.2] }));
    k.tube(0.03, 0.03, 0.05, 0.3, 0.708, 0.045, fine({ paint: 'trim', skin: 'plain' }), 9);
    dial(k, 0.24, 0.7, 0.045, 0.018, [0, 0, PI / 2]);
  });
}

/** A piston between two spots: a thick cylinder and a bright rod. */
function piston(k: Kit, a: Spot, b: Spot, r: number, look: Look = GUNMETAL): void {
  const m: Spot = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  k.rod(a, m, r, look);
  k.rod(m, b, r * 0.55, { paint: 0xc8ccd0, skin: 'plain' });
}

/** A round joint with a cog on it, facing sideways. */
function joint(k: Kit, x: number, y: number, z: number, r: number, paint: Paint = BRASS): void {
  k.tube(r, r, r * 0.9, x, y, z, { paint, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }, 10);
}

/** A mechanic in a powered frame: pistons along arms and legs, cogs at the joints, a launcher on the shoulder. */
export function exoTrooper(k: Kit): void {
  const w = 1.1;
  body(k, { legs: cloth('body', 0.75), chest: cloth('body', 0.85), sleeves: cloth('body', 0.85), gloves: LEATHER, bulk: w, right: [0.24, 0.63, 0.19], left: [0.26, 0.55, -0.14] });
  const knee = HIP * KNEE;
  k.both((s) => {
    const side = s > 0 ? 0 : 1;
    const z = s * 0.185;
    k.rigged(Kit.thigh(0, HIP, side), () => {
      k.box(0.062, 0.2, 0.026, 0.004, 0.37, z, { paint: 'trim', skin: 'hull', scale: 3 });
      piston(k, [0.07, 0.44, z * 0.9], [0.065, 0.29, z * 0.9], 0.017);
      joint(k, 0, HIP, z, 0.05);
      k.block(0.06, 0.13, 0.14, 0.045, 0.12, 0, 0.075, 0.38, s * 0.1, { paint: 'body', skin: 'hull', scale: 3 });
    });
    k.rigged(Kit.shin(0, HIP, side), () => {
      joint(k, 0.01, knee, z, 0.044);
      k.box(0.055, 0.2, 0.026, 0.0, 0.15, z, { paint: 'trim', skin: 'hull', scale: 3 });
      piston(k, [-0.06, 0.24, z * 0.95], [-0.05, 0.07, z * 0.95], 0.015);
      k.block(0.055, 0.15, 0.13, 0.05, 0.12, 0, 0.062, 0.155, s * 0.1, { paint: 'body', skin: 'hull', scale: 3 });
      k.block(0.29, 0.05, 0.17, 0.22, 0.14, -0.02, 0.035, 0.027, s * 0.115, { paint: DARK, skin: 'hull', scale: 3 });
      k.both((t) => k.box(0.05, 0.03, 0.045, 0.19, 0.02, s * 0.115 + t * 0.045, fine(STEELY)));
    });
  });
  above(k, () => {
    // Breastplate, collar, hip ring and the engine on the back.
    k.loft([[0.6, 0.115, 0.15], [0.68, 0.142, 0.19, 0.012], [0.76, 0.13, 0.186, 0.006], [0.805, 0.09, 0.13]], 0, 0, 0, { paint: 'body', skin: 'hull', scale: 2.4 }, 12);
    k.tube(0.034, 0.034, 0.014, 0.16, 0.7, 0, fine({ ...BRASSY, skin: 'hub', scale: 'fit', turn: [0, 0, PI / 2] }), 12);
    k.loft([[-0.03, 0.115, 0.178], [0.03, 0.115, 0.178]], 0, 0.49, 0, { paint: DARK, skin: 'hull', scale: 3 }, 12);
    k.box(0.15, 0.26, 0.26, -0.18, 0.7, 0, { paint: DARK, skin: 'hull', scale: 2.6 });
    k.box(0.02, 0.13, 0.18, -0.262, 0.72, 0, fine({ paint: STEEL, skin: 'vent', scale: 5 }));
    k.both((s) => {
      k.tube(0.022, 0.022, 0.16, -0.2, 0.9, s * 0.08, { paint: STEEL, skin: 'plain' }, 7);
      k.tube(0.03, 0.026, 0.05, -0.2, 0.96, s * 0.08, fine(GUNMETAL), 7);
      // Shoulder plates, and the arms of the frame.
      k.loft([[-0.03, 0.085, 0.075], [0.03, 0.088, 0.08], [0.07, 0.062, 0.056], [0.085, 0.025, 0.02]], 0, 0.78, s * 0.235, { paint: 'trim', skin: 'hull', scale: 3 }, 10);
      joint(k, -0.035, 0.6, s * 0.29, 0.042);
      piston(k, [-0.01, 0.77, s * 0.3], [-0.035, 0.61, s * 0.31], 0.018);
    });
    piston(k, [-0.03, 0.6, 0.29], [0.2, 0.64, 0.225], 0.02);
    piston(k, [0.12, 0.565, -0.25], [0.25, 0.55, -0.19], 0.02);
    k.box(0.09, 0.075, 0.09, 0.27, 0.55, -0.15, { paint: DARK, skin: 'hull', scale: 4 });
    k.both((t) => k.box(0.08, 0.022, 0.024, 0.34, 0.555, -0.15 + t * 0.03, fine(STEELY)));
    // A welding mask with a lit window.
    face(k, 0x2a2320, 0xa8764e);
    k.loft([[-0.09, 0.05, 0.05, 0.026], [-0.04, 0.09, 0.076, 0.012], [0.03, 0.098, 0.084], [0.08, 0.08, 0.072, -0.006], [0.108, 0.036, 0.036, -0.01]], 0, HEAD_Y, 0, { paint: 'trim', skin: 'hull', scale: 3 }, 12);
    k.box(0.02, 0.034, 0.088, 0.1, HEAD_Y + 0.014, 0, { paint: 0xffb648, skin: 'lamp', glow: true, shade: 0.9 });
    k.box(0.018, 0.05, 0.11, 0.094, HEAD_Y + 0.014, 0, fine({ paint: DARK, skin: 'plain' }));
    for (const y of [-0.034, -0.05, -0.066]) k.box(0.014, 0.007, 0.05, 0.088, HEAD_Y + y, 0, tiny({ paint: BLACK, skin: 'plain' }));
    // The launcher: a tube with a sight, a magazine and a shell showing.
    k.pipe(0.062, 0.062, 0.56, 0.06, 0.93, 0.225, { paint: 'body', shade: 0.75, skin: 'hull', scale: 3 }, 12);
    k.pipe(0.075, 0.08, 0.1, 0.35, 0.93, 0.225, { paint: 'trim', skin: 'plain' }, 12);
    k.pipe(0.055, 0.02, 0.05, 0.39, 0.93, 0.225, fine({ paint: 0xc8402c, skin: 'plain' }), 10);
    k.pipe(0.082, 0.064, 0.08, -0.25, 0.93, 0.225, GUNMETAL, 12);
    k.box(0.14, 0.12, 0.05, 0.0, 1.0, 0.225, { paint: DARK, skin: 'hull', scale: 4 });
    k.box(0.09, 0.05, 0.05, 0.16, 0.955, 0.155, fine(GUNMETAL));
    k.pipe(0.018, 0.018, 0.01, 0.21, 0.955, 0.155, tiny({ paint: 0xff5a3a, skin: 'lamp', glow: true }), 7);
    k.rod([0.22, 0.87, 0.225], [0.24, 0.66, 0.2], 0.016, fine(GUNMETAL));
  });
}

// ---- Electrical Engineering ----

/** A clear shield over the face, hinged on the hat. */
function faceShield(k: Kit, tint: number): void {
  k.loft([[-0.095, 0.052, 0.052, 0.054], [-0.04, 0.068, 0.076, 0.052], [0.02, 0.07, 0.082, 0.05], [0.05, 0.062, 0.076, 0.048]], 0, HEAD_Y, 0, { paint: tint, skin: 'glass', scale: 'fit' }, 14);
  k.loft([[-0.01, 0.075, 0.09, 0.046], [0.012, 0.075, 0.09, 0.044]], 0, HEAD_Y + 0.05, 0, fine({ paint: BLACK, skin: 'plain' }), 14);
}

/** Straps of a climbing harness, with rings. */
function harness(k: Kit, look: Look, w = 1): void {
  k.both((s) => {
    k.limb([0.108 * w, 0.71, s * 0.05], [0.06 * w, 0.812, s * 0.085 * w], 0.014, 0.014, look, 4);
    k.limb([0.1 * w, 0.55, s * 0.1 * w], [0.11 * w, 0.71, s * 0.05], 0.014, 0.014, look, 4);
    k.ring(0.02, 0.006, 0.05, 0.5, s * 0.145 * w, tiny({ ...STEELY, turn: [PI / 2, 0, 0] }), 8);
  });
  k.box(0.012, 0.03, 0.12, 0.114 * w, 0.7, 0, look);
  k.ring(0.017, 0.006, 0.124 * w, 0.7, 0, tiny({ ...STEELY, turn: [0, 0, PI / 2] }), 8);
}

/** Orange rubber gloves with long cuffs, over the sleeves. */
function rubberCuffs(k: Kit, right: Spot, left: Spot): void {
  for (const [elbow, hand] of [[[-0.035, 0.6, 0.235], right], [[0.13, 0.565, -0.205], left]] as const) {
    const at = (t: number): Spot => [elbow[0] + (hand[0] - elbow[0]) * t, elbow[1] + (hand[1] - elbow[1]) * t, elbow[2] + (hand[2] - elbow[2]) * t];
    k.limb(at(0.3), at(0.85), 0.05, 0.04, { paint: GLOVE_ORANGE, skin: 'plain', scale: 2 }, 8);
    k.rod(at(0.24), at(0.31), 0.054, fine({ paint: GLOVE_ORANGE, skin: 'plain', shade: 0.75 }));
  }
}

/** Brown insulator discs on a rod along x. */
function discs(k: Kit, x: number, y: number, z: number, n: number, step: number, r: number): void {
  for (let i = 0; i < n; i++) k.pipe(r, r * 0.72, step * 0.6, x + i * step, y, z, { paint: 0x8a4b36, skin: 'plain', fine: i % 2 === 1 }, 9);
}

/** A line worker: face shield, rubber gloves, harness and a coil of cable; the rifle ends in insulators and a spark. */
export function voltRifleman(k: Kit): void {
  const [right, left]: [Spot, Spot] = [[0.17, 0.6, 0.07], [0.33, 0.61, 0.01]];
  body(k, { legs: cloth('trim', 1.25), chest: cloth('body'), sleeves: cloth('body'), gloves: { paint: GLOVE_ORANGE, skin: 'plain' }, taped: true, boots: { paint: 0x26221f, skin: 'leather', scale: 3 }, right, left });
  above(k, () => {
    k.loft([[0.6, 0.0945, 0.138], [0.628, 0.0985, 0.145, 0.002]], 0, 0, 0, TAPE, 14);
    rubberCuffs(k, right, left);
    harness(k, { paint: 'trim', skin: 'webbing', scale: 4, shade: 1.2 });
    belt(k, 1, { ...LEATHER, paint: 0x5a3c26 }, [2.2, -2.2, -1.1]);
    // Pliers and a tester in the pouches; cable on the hip.
    k.both((t) => k.rod([0.02 + t * 0.008, 0.44, -0.158], [0.02 - t * 0.012, 0.56, -0.152], 0.007, tiny({ paint: 0xc83a2a, skin: 'plain' })));
    for (const r of [0.066, 0.052]) k.ring(r, 0.014, -0.02, 0.47, 0.168 + (0.066 - r), fine({ paint: r > 0.06 ? 0x1f2022 : 0xc8402c, skin: 'webbing', scale: 6, turn: [PI / 2, 0, 0] }), 14);
    // The battery pack: ribs, lights and two terminals.
    k.box(0.11, 0.24, 0.21, -0.155, 0.68, 0, { paint: 'trim', skin: 'hull', scale: 3, shade: 1.15 });
    k.box(0.014, 0.12, 0.15, -0.214, 0.7, 0, fine({ paint: DARK, skin: 'vent', scale: 7 }));
    for (const [n, z] of [-0.05, 0, 0.05].entries()) k.box(0.01, 0.016, 0.026, -0.215, 0.605, z, fine({ paint: n < 2 ? 0x5dff7a : SPARK, skin: 'lamp', glow: true }));
    k.both((s) => {
      k.tube(0.02, 0.014, 0.055, -0.15, 0.825, s * 0.06, { paint: 0x8a4b36, skin: 'plain' }, 8);
      k.ball(0.015, -0.15, 0.862, s * 0.06, fine({ paint: COPPER, skin: 'plain' }), 1, 7);
    });
    hose(k, 0.011, { paint: 0x1f2022, skin: 'plain' }, [-0.15, 0.86, 0.06], [-0.16, 0.78, 0.15], [-0.07, 0.56, 0.2], [0.08, 0.5, 0.17], [0.17, 0.585, 0.07]);
    face(k, 0x2a211a);
    hardHat(k, { paint: 'trim', shade: 1.35, skin: 'plain', scale: 3 }, true);
    faceShield(k, 0x8fc4cc);
    // The rifle.
    k.box(0.15, 0.056, 0.042, 0.2, 0.638, 0.045, { paint: 'body', skin: 'hull', scale: 4, shade: 0.95 });
    k.box(0.1, 0.034, 0.03, 0.075, 0.632, 0.045, GUNMETAL);
    k.box(0.026, 0.062, 0.026, 0.165, 0.587, 0.045, fine({ ...GUNMETAL, turn: [0, 0, -0.3] }));
    k.pipe(0.012, 0.012, 0.3, 0.41, 0.642, 0.045, GUNMETAL, 6);
    discs(k, 0.3, 0.642, 0.045, 5, 0.034, 0.031);
    k.both((s) => k.limb([0.5, 0.642, 0.045], [0.575, 0.642, 0.045 + s * 0.028], 0.007, 0.005, fine({ paint: COPPER, skin: 'plain' }), 5));
    k.ball(0.021, 0.555, 0.642, 0.045, { paint: SPARK, skin: 'lamp', glow: true }, 1, 8);
  });
}

/** Copper windings round a line along x. */
function windings(k: Kit, x: number, y: number, z: number, long: number, r: number, n: number): void {
  k.pipe(r * 0.62, r * 0.62, long, x + long / 2, y, z, GUNMETAL, 8);
  for (let i = 0; i < n; i++) k.pipe(r, r, (long / n) * 0.62, x + ((i + 0.5) * long) / n, y, z, { paint: COPPER, skin: 'plain', scale: 3 }, 10);
}

/** A high-voltage engineer in an arc-flash suit: hood with a visor, capacitors on the back, a long coil gun. */
export function coilgunner(k: Kit): void {
  const suit = cloth('body');
  const w = 1.1;
  body(k, { legs: { ...suit, shade: 0.94 }, chest: suit, sleeves: suit, gloves: { paint: GLOVE_ORANGE, skin: 'plain' }, bulk: w, taped: true, boots: { paint: 0x26221f, skin: 'leather', scale: 3 }, right: [0.17, 0.6, 0.075], left: [0.4, 0.61, 0.02] });
  above(k, () => {
    // The long coat of the suit, its seams, and a harness.
    k.loft([[0.4, 0.115, 0.158], [0.5, 0.108, 0.152], [0.56, 0.102, 0.142]], 0, 0, 0, { ...suit, shade: 0.97 }, 12);
    k.box(0.012, 0.36, 0.018, 0.118, 0.61, 0, tiny({ paint: 'trim', skin: 'webbing', shade: 1.3 }));
    harness(k, { paint: 'trim', skin: 'webbing', scale: 4, shade: 1.3 }, w);
    belt(k, w, { paint: 'trim', skin: 'webbing', scale: 4, shade: 1.3 }, [1.7, -1.7]);
    // The hood with its dark visor.
    hood(k, suit, 1.18);
    k.loft([[-0.055, 0.058, 0.07, 0.05], [0.0, 0.066, 0.08, 0.05], [0.055, 0.056, 0.07, 0.046]], 0, HEAD_Y, 0, { paint: 0x3a5a4a, skin: 'glass', scale: 'fit' }, 14);
    k.loft([[0.05, 0.062, 0.078, 0.048], [0.066, 0.06, 0.076, 0.044]], 0, HEAD_Y, 0, fine({ paint: 'trim', skin: 'plain', shade: 1.3 }), 14);
    k.loft([[0.0, 0.116, 0.108, -0.012], [0.03, 0.115, 0.107, -0.014], [0.07, 0.092, 0.086, -0.016], [0.095, 0.045, 0.045, -0.016]], 0, HEAD_Y + 0.045, 0, { paint: 'trim', shade: 1.35, skin: 'plain', scale: 3 }, 12);
    // Four capacitors in a frame, joined by a copper bar.
    k.box(0.05, 0.3, 0.27, -0.145, 0.69, 0, { paint: DARK, skin: 'hull', scale: 3 });
    for (const [n, z] of [-0.1, -0.034, 0.034, 0.1].entries()) {
      k.limb([-0.195, 0.59, z], [-0.195, 0.79, z], 0.03, 0.03, { paint: n % 2 ? 'trim' : 'body', skin: 'plain', shade: n % 2 ? 1.3 : 0.9 }, 9);
      k.tube(0.012, 0.012, 0.04, -0.195, 0.845, z, fine({ paint: COPPER, skin: 'plain' }), 6);
      k.tube(0.032, 0.032, 0.014, -0.195, 0.77, z, tiny({ paint: SPARK, skin: 'lamp', glow: true }), 9);
    }
    k.box(0.016, 0.014, 0.25, -0.195, 0.866, 0, fine({ paint: COPPER, skin: 'plain' }));
    for (const s of [0, 0.03]) hose(k, 0.013, { paint: s ? 0xc8402c : 0x1f2022, skin: 'plain' }, [-0.19, 0.86, 0.1 - s], [-0.17, 0.78, 0.18 - s], [-0.07, 0.56 + s, 0.22], [0.08, 0.5 + s, 0.19], [0.16, 0.62, 0.08]);
    // The gun: two rails, windings, a glowing gap at the muzzle.
    k.box(0.2, 0.085, 0.062, 0.18, 0.655, 0.05, { paint: 'body', skin: 'hull', scale: 4 });
    k.box(0.09, 0.044, 0.036, 0.045, 0.64, 0.05, GUNMETAL);
    k.box(0.028, 0.068, 0.028, 0.165, 0.588, 0.055, fine({ ...GUNMETAL, turn: [0, 0, -0.3] }));
    windings(k, 0.28, 0.662, 0.05, 0.4, 0.042, 7);
    k.both((s) => k.box(0.52, 0.018, 0.013, 0.5, 0.662, 0.05 + s * 0.048, STEELY));
    k.box(0.05, 0.05, 0.12, 0.72, 0.662, 0.05, { paint: 'trim', skin: 'hull', scale: 4, shade: 1.3 });
    k.ball(0.024, 0.755, 0.662, 0.05, { paint: SPARK, skin: 'lamp', glow: true }, 1, 8);
    k.box(0.1, 0.026, 0.026, 0.2, 0.713, 0.05, tiny(GUNMETAL));
    k.pipe(0.02, 0.02, 0.08, 0.21, 0.735, 0.05, fine(GUNMETAL), 7);
  });
}

// ---- Chemical Engineering ----

const COVERALL = (shade = 1): Look => ({ paint: 'body', skin: 'cloth', scale: 2.4, shade: shade * 0.95 });
const NITRILE: Look = { paint: 0x3a5fae, skin: 'plain', scale: 2 };
const RUBBER_BOOTS: Look = { paint: 0x23262a, skin: 'plain', scale: 2 };

/** A round-bottomed or cone-shaped flask with something glowing in it. */
function flask(k: Kit, x: number, y: number, z: number, r: number, paint = ACID): void {
  k.tube(r, r * 0.3, r * 1.7, x, y, z, { paint, skin: 'lamp', glow: true, shade: 0.8 }, 8);
  k.tube(r * 0.32, r * 0.32, r * 0.8, x, y + r * 1.2, z, tiny({ paint: 0xcfe6e6, skin: 'glass', scale: 'fit' }), 7);
  k.tube(r * 0.38, r * 0.3, r * 0.4, x, y + r * 1.75, z, tiny({ paint: 0x8a6a44, skin: 'wood' }), 6);
}

/** A gas meter with a lit screen on the chest. */
function meter(k: Kit, x: number, y: number, z: number): void {
  k.box(0.03, 0.062, 0.046, x, y, z, fine({ paint: HAZARD, skin: 'plain' }));
  k.box(0.006, 0.024, 0.032, x + 0.016, y + 0.01, z, tiny({ paint: 0x7dffb0, skin: 'lamp', glow: true }));
}

/** A process engineer in a hooded coverall with a full-face respirator, a small air bottle and a carbine. */
export function maskedTrooper(k: Kit): void {
  body(k, { legs: COVERALL(0.7), chest: COVERALL(), sleeves: COVERALL(), gloves: NITRILE, boots: RUBBER_BOOTS, pads: { paint: 'trim', skin: 'plain' } });
  above(k, () => {
    // An armoured vest in the owner's colour, over the coverall with its taped seams.
    k.loft([[0.575, 0.1, 0.136], [0.68, 0.115, 0.164, 0.006], [0.76, 0.104, 0.174], [0.808, 0.076, 0.13]], 0, 0, 0, { paint: 'trim', skin: 'webbing', scale: 3, shade: 1.1 }, 14);
    for (const z of [-0.07, 0, 0.07]) k.box(0.034, 0.07, 0.05, 0.12, 0.61, z, fine({ paint: 'trim', skin: 'webbing', scale: 5, shade: 0.8 }));
    belt(k, 1, WEB, [1.6, -1.6]);
    meter(k, 0.122, 0.715, 0.06);
    k.limb([-0.145, 0.57, 0.045], [-0.145, 0.76, 0.045], 0.046, 0.046, { paint: 0xe0b52a, skin: 'plain', scale: 2 }, 10);
    k.tube(0.048, 0.048, 0.03, -0.145, 0.7, 0.045, fine({ paint: BLACK, skin: 'plain' }), 10);
    k.tube(0.014, 0.014, 0.05, -0.145, 0.82, 0.045, fine(STEELY), 7);
    k.box(0.07, 0.18, 0.09, -0.135, 0.66, -0.06, fine({ paint: 'trim', skin: 'webbing', scale: 4, shade: 0.85 }));
    hose(k, 0.013, fine({ paint: 0x24262a, skin: 'ribs', scale: 14 }), [-0.145, 0.84, 0.045], [-0.1, 0.86, 0.1], [0.05, 0.82, 0.11], [0.1, HEAD_Y - 0.06, 0.02]);
    hood(k, COVERALL(1.02));
    respirator(k, 'trim', true);
    carbine(k, 0.1, 0x2b2e32, 'trim');
  });
}

/** Sealed in a hazmat suit with a window, a tank of acid on the back and a long lance. */
export function sprayer(k: Kit): void {
  const suit: Look = { paint: 'body', skin: 'cloth', scale: 1.7, shade: 1.12 };
  const w = 1.14;
  body(k, { legs: { ...suit, shade: 0.92 }, chest: suit, sleeves: suit, gloves: { paint: 0x26292d, skin: 'plain' }, boots: { paint: 0xe0b52a, skin: 'plain', scale: 2 }, bulk: w, right: [0.16, 0.585, 0.1], left: [0.36, 0.565, 0.03] });
  above(k, () => {
    // The roomy hood and its wide window.
    k.loft([[-0.14, 0.09, 0.13, -0.004], [-0.08, 0.098, 0.106, -0.002], [0.0, 0.112, 0.106], [0.07, 0.104, 0.098, -0.004], [0.118, 0.07, 0.068, -0.008], [0.136, 0.03, 0.03, -0.01]], 0, HEAD_Y, 0, suit, 14);
    k.loft([[-0.05, 0.062, 0.082, 0.056], [0.005, 0.066, 0.088, 0.056], [0.06, 0.056, 0.078, 0.052]], 0, HEAD_Y, 0, { paint: 0x2f4a52, skin: 'glass', scale: 'fit' }, 14);
    k.loft([[0.056, 0.062, 0.085, 0.053], [0.072, 0.058, 0.08, 0.05]], 0, HEAD_Y, 0, fine({ paint: 'trim', skin: 'plain' }), 14);
    k.loft([[-0.066, 0.064, 0.086, 0.054], [-0.05, 0.068, 0.09, 0.055]], 0, HEAD_Y, 0, fine({ paint: 'trim', skin: 'plain' }), 14);
    // Vest, belt and a warning diamond.
    k.loft([[0.6, 0.108, 0.156], [0.69, 0.128, 0.19, 0.006], [0.76, 0.118, 0.198], [0.81, 0.084, 0.145]], 0, 0, 0, { paint: 'trim', skin: 'webbing', scale: 3, shade: 1.05 }, 12);
    k.box(0.008, 0.07, 0.07, 0.13, 0.69, 0, fine({ paint: HAZARD, skin: 'plain', turn: [PI / 4, 0, 0] }));
    k.box(0.01, 0.04, 0.012, 0.133, 0.69, 0, tiny({ paint: BLACK, skin: 'plain' }));
    belt(k, w, WEB, [1.7]);
    // The tank: glass in a steel cage, with dial and valve wheel.
    k.limb([-0.215, 0.58, 0], [-0.215, 0.83, 0], 0.092, 0.092, LIQUID, 12);
    for (const y of [0.55, 0.7, 0.86]) k.tube(0.1, 0.1, 0.034, -0.215, y, 0, { paint: 'trim', skin: 'plain', shade: 1.1 }, 12);
    for (const a of [0.8, 2.3, 3.95, 5.4]) k.rod([-0.215 + Math.cos(a) * 0.098, 0.54, Math.sin(a) * 0.098], [-0.215 + Math.cos(a) * 0.098, 0.88, Math.sin(a) * 0.098], 0.009, fine(STEELY));
    k.dome(0.075, -0.215, 0.875, 0, STEELY, 0.7, 10);
    k.ring(0.03, 0.007, -0.215, 0.955, 0, tiny({ paint: 0xc8402c, skin: 'plain' }), 10);
    k.tube(0.01, 0.01, 0.04, -0.215, 0.94, 0, fine(STEELY), 6);
    dial(k, -0.3, 0.78, 0.045, 0.028, [0, PI - 0.4, 0]);
    hose(k, 0.017, { paint: 0x24262a, skin: 'ribs', scale: 12 }, [-0.2, 0.55, 0.09], [-0.13, 0.47, 0.18], [0.03, 0.46, 0.2], [0.15, 0.58, 0.08]);
    // The lance.
    k.box(0.1, 0.05, 0.036, 0.17, 0.605, 0.065, { paint: 'trim', skin: 'plain' });
    k.pipe(0.014, 0.014, 0.42, 0.4, 0.61, 0.065, STEELY, 7);
    k.pipe(0.022, 0.022, 0.1, 0.36, 0.61, 0.065, fine({ paint: BLACK, skin: 'webbing', scale: 6 }), 8);
    k.pipe(0.016, 0.046, 0.075, 0.645, 0.61, 0.065, { paint: 'trim', skin: 'plain' }, 9);
    k.pipe(0.03, 0.03, 0.006, 0.684, 0.61, 0.065, { paint: ACID, skin: 'lamp', glow: true }, 8);
  });
}

/** In a rubber apron with flasks on the belt, and a launcher with a glowing drum. */
export function acidGrenadier(k: Kit): void {
  const w = 1.1;
  const rubber: Look = { paint: 0x34393d, skin: 'plain', scale: 1.6 };
  body(k, { legs: COVERALL(0.68), chest: COVERALL(), sleeves: COVERALL(), gloves: { paint: 0x26292d, skin: 'plain' }, boots: RUBBER_BOOTS, bulk: w, right: [0.17, 0.6, 0.08], left: [0.36, 0.6, 0.02] });
  above(k, () => {
    k.block(0.024, 0.2, 0.23, 0.022, 0.17, 0, 0.122, 0.665, 0, { ...rubber, turn: [0, 0, 0.03] });
    k.block(0.024, 0.24, 0.3, 0.022, 0.24, 0.012, 0.125, 0.44, 0, { ...rubber, turn: [0, 0, 0.07] });
    k.both((s) => k.limb([0.11, 0.76, s * 0.085], [0.0, 0.828, s * 0.085], 0.013, 0.013, fine(rubber), 4));
    k.box(0.01, 0.075, 0.075, 0.14, 0.68, 0, fine({ paint: 'trim', skin: 'plain', turn: [PI / 4, 0, 0] }));
    belt(k, w, { paint: 'trim', skin: 'webbing', scale: 4 }, []);
    // Flasks along the belt and across the chest.
    for (const a of [0.55, -0.55, 1.15, -1.15, 1.8, -1.8]) flask(k, Math.cos(a) * 0.128, 0.49, Math.sin(a) * 0.17, 0.03, Math.abs(a) > 1 && a > 0 ? 0xffb03a : ACID);
    // A cool-box of spare shells on the back.
    k.box(0.13, 0.23, 0.24, -0.17, 0.68, 0, { paint: 'trim', skin: 'hull', scale: 3 });
    k.box(0.14, 0.035, 0.25, -0.17, 0.8, 0, fine({ paint: 'trim', skin: 'plain', shade: 1.2 }));
    k.box(0.008, 0.08, 0.08, -0.238, 0.67, 0, fine({ paint: HAZARD, skin: 'plain', turn: [PI / 4, 0, 0] }));
    for (const z of [-0.07, 0, 0.07]) k.tube(0.024, 0.024, 0.07, -0.17, 0.845, z, { paint: ACID, skin: 'lamp', glow: true, shade: 0.8 }, 8);
    hood(k, COVERALL(1.02));
    respirator(k, 0xe0b52a, true);
    // The launcher.
    k.pipe(0.042, 0.042, 0.26, 0.44, 0.655, 0.05, GUNMETAL, 10);
    k.pipe(0.05, 0.05, 0.03, 0.57, 0.655, 0.05, { paint: 'trim', skin: 'plain' }, 10);
    k.pipe(0.033, 0.033, 0.006, 0.588, 0.655, 0.05, fine({ paint: BLACK, skin: 'plain' }), 10);
    k.pipe(0.078, 0.078, 0.09, 0.27, 0.64, 0.05, LIQUID, 12);
    k.both((s) => k.pipe(0.083, 0.083, 0.02, 0.27 + s * 0.045, 0.64, 0.05, { paint: 'trim', skin: 'hub', scale: 'fit' }, 12));
    k.box(0.12, 0.05, 0.04, 0.15, 0.655, 0.05, GUNMETAL);
    k.box(0.09, 0.044, 0.034, 0.045, 0.645, 0.05, { paint: 'trim', skin: 'plain' });
    k.box(0.028, 0.068, 0.028, 0.165, 0.605, 0.055, fine({ ...GUNMETAL, turn: [0, 0, -0.3] }));
  });
}

/** A laboratory runner: white coat flying, goggles, and injectors glowing on arm and back. */
export function stimRunner(k: Kit): void {
  const STIM = 0xff5ad0;
  const coat: Look = { paint: 0xe9ecea, skin: 'cloth', scale: 2 };
  body(k, { legs: { paint: 'body', skin: 'cloth', scale: 2.4, shade: 0.78 }, chest: COVERALL(), sleeves: coat, gloves: NITRILE, bulk: 0.94, boots: { paint: 'trim', skin: 'plain', scale: 2 }, right: [0.17, 0.6, 0.08], left: [0.29, 0.6, 0.01] });
  above(k, () => {
    // The coat: open in front, its tails behind and at the sides.
    k.loft([[0.55, 0.09, 0.128, -0.016], [0.64, 0.096, 0.146, -0.014], [0.72, 0.1, 0.162, -0.012], [0.795, 0.074, 0.135, -0.012], [0.825, 0.05, 0.07, -0.01]], 0, 0, 0, coat, 14);
    k.block(0.03, 0.22, 0.27, 0.03, 0.22, 0.045, -0.12, 0.46, 0, { ...coat, turn: [0, 0, -0.05] });
    k.both((s) => {
      k.block(0.15, 0.2, 0.022, 0.14, 0.022, 0.01, -0.035, 0.465, s * 0.138, { ...coat, turn: [s * 0.1, 0, -0.08] });
      k.block(0.012, 0.19, 0.055, 0.012, 0.035, -0.008, 0.094, 0.68, s * 0.045, { ...coat, shade: 1.06, turn: [s * 0.08, 0, 0.04] });
    });
    k.box(0.01, 0.2, 0.055, 0.092, 0.66, 0, { paint: 'body', skin: 'cloth', scale: 3 });
    k.box(0.01, 0.045, 0.04, 0.1, 0.71, -0.1, tiny({ paint: 'trim', skin: 'plain' }));
    for (const [n, z] of [-0.112, -0.1, -0.088].entries()) k.rod([0.106, 0.715, z], [0.106, 0.75, z], 0.004, tiny({ paint: [0xc8402c, 0x2f5d9a, 0x222222][n]!, skin: 'plain' }));
    belt(k, 0.96, WEB, [1.4, -1.4]);
    // Three vials on the back, in a rack with tubes to the neck; one more on the arm.
    k.box(0.05, 0.13, 0.17, -0.13, 0.72, 0, { paint: 'trim', skin: 'hull', scale: 4 });
    for (const z of [-0.05, 0, 0.05]) {
      k.limb([-0.165, 0.67, z], [-0.165, 0.79, z], 0.02, 0.02, { paint: STIM, skin: 'lamp', glow: true, shade: 0.9 }, 8);
      k.tube(0.024, 0.024, 0.02, -0.165, 0.82, z, fine(STEELY), 7);
    }
    hose(k, 0.008, fine({ paint: STIM, skin: 'lamp', glow: true, shade: 0.7 }), [-0.165, 0.82, 0.05], [-0.09, 0.87, 0.075], [-0.03, 0.85, 0.05]);
    k.limb([0.0, 0.72, 0.225], [-0.02, 0.65, 0.245], 0.015, 0.015, { paint: STIM, skin: 'lamp', glow: true, shade: 0.9 }, 6);
    // Head: tousled hair, goggles, a half mask.
    face(k, 0x6a3a1c);
    k.lump(0.075, -0.012, HEAD_Y + 0.055, 0, { paint: 0x6a3a1c, skin: 'cloth', scale: 6 }, 0.62, 3);
    k.lump(0.045, 0.035, HEAD_Y + 0.08, 0.02, fine({ paint: 0x7a4824, skin: 'cloth', scale: 6 }), 0.7, 5);
    k.box(0.03, 0.045, 0.12, 0.066, HEAD_Y + 0.012, 0, { paint: 'trim', skin: 'plain' });
    k.box(0.01, 0.03, 0.1, 0.083, HEAD_Y + 0.012, 0, { paint: 0xa8f0ff, skin: 'glass', scale: 'fit' });
    k.loft([[-0.01, 0.075, 0.068], [0.01, 0.075, 0.068]], -0.004, HEAD_Y + 0.012, 0, fine({ paint: BLACK, skin: 'webbing' }), 12);
    respirator(k, 'trim', false);
    // A short injector gun.
    k.box(0.13, 0.05, 0.036, 0.22, 0.636, 0.045, GUNMETAL);
    k.box(0.026, 0.06, 0.026, 0.175, 0.59, 0.05, fine({ ...GUNMETAL, turn: [0, 0, -0.3] }));
    k.box(0.03, 0.1, 0.024, 0.245, 0.575, 0.045, fine({ paint: 'trim', skin: 'plain' }));
    k.pipe(0.013, 0.013, 0.12, 0.34, 0.642, 0.045, GUNMETAL, 7);
    k.pipe(0.02, 0.02, 0.05, 0.225, 0.675, 0.045, fine({ paint: STIM, skin: 'lamp', glow: true }), 7);
  });
}

/** Muscles over a swinging arm, from shoulder to fist. */
function brawn(k: Kit, w: number, tone: Look, fist: Look, size: number): void {
  k.both((s) => {
    k.rigged(Kit.arm(0, 0.765, s > 0 ? 1 : 0, 0.42), () => {
      const z = 0.185 * w * s;
      k.ball(0.092 * size, 0, 0.765, z * 1.04, tone, 0.95, 10);
      k.limb([0, 0.73, z * 1.12], [-0.012, 0.6, z * 1.38], 0.08 * size, 0.062 * size, tone, 9);
      k.ball(0.066 * size, 0.034, 0.67, z * 1.24, fine(tone), 1.25, 8);
      k.limb([-0.012, 0.59, z * 1.38], [0.1, 0.42, z * 1.4], 0.066 * size, 0.05 * size, tone, 9);
      k.box(0.13 * size, 0.125 * size, 0.12 * size, 0.125, 0.385, z * 1.4, fist);
      for (const q of [-1, 0, 1]) k.box(0.035, 0.042 * size, 0.03 * size, 0.125 + 0.075 * size, 0.38, z * 1.4 + q * 0.036 * size, fine({ ...STEELY }));
    });
  });
}

/** Swollen with catalyst: a torn suit, bare arms, steel gauntlets, tubes from the back into the shoulders. */
export function catalyzedBruiser(k: Kit): void {
  const w = 1.34;
  const tone: Look = { paint: 0x9db56e, skin: 'flesh', scale: 2 };
  body(k, { legs: { paint: 'body', skin: 'cloth', scale: 2, shade: 0.72 }, chest: tone, sleeves: tone, gloves: tone, bulk: w, boots: { paint: 0x2f3438, skin: 'leather', scale: 3 }, swinging: true, pads: { paint: 'trim', skin: 'hull', scale: 4 } });
  brawn(k, w, tone, { paint: 0x5b6066, skin: 'hull', scale: 4 }, 1.18);
  above(k, () => {
    // What is left of the suit, torn at the edge; chest muscles above it.
    k.loft([[0.44, 0.122, 0.178], [0.53, 0.116, 0.166], [0.62, 0.126, 0.182], [0.66, 0.132, 0.196, 0.004]], 0, 0, 0, { paint: 'body', skin: 'cloth', scale: 2, shade: 0.9 }, 12);
    for (let n = 0; n < 9; n++) {
      const a = n * 0.698;
      k.block(0.02, 0.06, 0.07, 0.012, 0.012, 0, Math.cos(a) * 0.13, 0.685, Math.sin(a) * 0.196, fine({ paint: 'body', skin: 'cloth', scale: 2, shade: 0.9, turn: [0, -a, 0] }));
    }
    k.both((s) => {
      k.ball(0.078, 0.075, 0.735, s * 0.075, tone, 0.72, 9);
      k.ball(0.07, -0.03, 0.83, s * 0.09, tone, 0.75, 8);
      // Straps and tubes.
      k.limb([0.14, 0.62, s * 0.1], [0.04, 0.86, s * 0.1], 0.018, 0.018, { paint: 'trim', skin: 'webbing', scale: 4 }, 4);
      hose(k, 0.015, { paint: ACID, skin: 'lamp', glow: true, shade: 0.8 }, [-0.2, 0.86, s * 0.06], [-0.12, 0.96, s * 0.14], [0.0, 0.86, s * 0.23]);
      k.tube(0.026, 0.026, 0.03, 0, 0.85, s * 0.235, fine(STEELY), 8);
      k.limb([-0.2, 0.62, s * 0.075], [-0.2, 0.82, s * 0.075], 0.05, 0.05, LIQUID, 10);
      for (const y of [0.6, 0.72, 0.84]) k.tube(0.056, 0.056, 0.026, -0.2, y, s * 0.075, { paint: 'trim', skin: 'plain' }, 10);
    });
    k.box(0.05, 0.28, 0.26, -0.15, 0.72, 0, { paint: DARK, skin: 'hull', scale: 3 });
    belt(k, w, { paint: 'trim', skin: 'webbing', scale: 4 }, [1.5, -1.5]);
    k.at(0.03, 0.02, 0, () => {
      face(k, 0x3a4a2a, 0x9db56e);
      respirator(k, 'trim', true);
      k.loft([[0.03, 0.088, 0.078, -0.006], [0.07, 0.078, 0.07, -0.008], [0.1, 0.045, 0.042, -0.01]], 0, HEAD_Y, 0, { paint: 'trim', skin: 'hull', scale: 4 }, 10);
    });
  });
}

/** The last stage: a hulking body with plates grown and bolted on, spikes, and a reactor on its back. (Drawn larger by the scene.) */
export function apexMutant(k: Kit): void {
  const w = 1.5;
  const tone: Look = { paint: 0x86a855, skin: 'flesh', scale: 1.6 };
  const hide: Look = { paint: 0x5f7f3c, skin: 'leather', scale: 1.6 };
  body(k, { legs: hide, chest: tone, sleeves: tone, gloves: tone, bulk: w, boots: { paint: 0x4c6a30, skin: 'leather', scale: 2 }, swinging: true, pads: { paint: 'trim', skin: 'hull', scale: 4 } });
  brawn(k, w, tone, hide, 1.36);
  const claw: Look = { paint: 0xe6dcc0, skin: 'plain' };
  k.both((s) => {
    // Claws on hands and feet.
    k.rigged(Kit.arm(0, 0.765, s > 0 ? 1 : 0, 0.42), () => {
      for (const q of [-1, 0, 1]) k.limb([0.19, 0.36, s * 0.388 + q * 0.045], [0.26, 0.3, s * 0.388 + q * 0.055], 0.018, 0.003, claw, 6);
      k.limb([-0.02, 0.58, s * 0.38], [-0.12, 0.62, s * 0.42], 0.026, 0.003, fine(claw), 6);
    });
    k.rigged(Kit.shin(0, HIP, s > 0 ? 0 : 1), () => {
      for (const q of [-1, 0, 1]) k.limb([0.14, 0.03, s * 0.145 + q * 0.04], [0.21, 0.012, s * 0.145 + q * 0.05], 0.017, 0.003, fine(claw), 6);
    });
  });
  above(k, () => {
    k.both((s) => {
      // Chest, belly and the great muscles of neck and back.
      k.ball(0.105, 0.085, 0.725, s * 0.088, tone, 0.75, 11);
      k.ball(0.1, -0.05, 0.835, s * 0.11, tone, 0.8, 10);
      k.ball(0.05, 0.12, 0.6, s * 0.04, fine(tone), 0.7, 8);
      k.ball(0.048, 0.122, 0.54, s * 0.038, fine(tone), 0.7, 8);
      // Plates on the shoulders, with spikes.
      k.loft([[-0.03, 0.135, 0.12], [0.03, 0.128, 0.115], [0.075, 0.08, 0.075], [0.095, 0.03, 0.03]], -0.01, 0.82, s * 0.3, { paint: 'trim', skin: 'hull', scale: 3 }, 11);
      for (const [x, y, lean] of [[-0.09, 0.88, -0.05], [0.0, 0.9, 0.0], [0.08, 0.875, 0.05]] as const) k.limb([x, y, s * 0.31], [x + lean, y + 0.13, s * 0.36], 0.026, 0.003, claw, 7);
      hose(k, 0.02, { paint: ACID, skin: 'lamp', glow: true, shade: 0.85 }, [-0.23, 0.84, s * 0.06], [-0.16, 0.98, s * 0.16], [-0.02, 0.92, s * 0.24]);
      k.box(0.03, 0.11, 0.03, 0.135, 0.65, s * 0.135, fine({ paint: STEEL, skin: 'plain', turn: [0, 0, 0.2] }));
    });
    // The reactor, and veins of acid.
    k.tube(0.11, 0.11, 0.05, -0.23, 0.6, 0, { paint: 'trim', skin: 'hull', scale: 4 }, 12);
    k.tube(0.09, 0.09, 0.24, -0.23, 0.73, 0, LIQUID, 12);
    k.tube(0.11, 0.1, 0.05, -0.23, 0.86, 0, { paint: 'trim', skin: 'hull', scale: 4 }, 12);
    for (const a of [1.6, 3.14, 4.7]) k.rod([-0.23 + Math.cos(a) * 0.1, 0.6, Math.sin(a) * 0.1], [-0.23 + Math.cos(a) * 0.1, 0.86, Math.sin(a) * 0.1], 0.013, STEELY);
    for (const y of [0.92, 0.99, 1.04]) k.limb([-0.1 - (1.04 - y) * 0.6, y, 0], [-0.19 - (1.04 - y) * 0.6, y + 0.07, 0], 0.024, 0.003, fine(claw), 6);
    belt(k, w * 1.02, { paint: 'trim', skin: 'webbing', scale: 3 }, []);
    k.block(0.026, 0.16, 0.14, 0.03, 0.2, 0.0, 0.145, 0.42, 0, { paint: 0x4a3626, skin: 'leather', scale: 2 });
    for (const z of [-0.07, 0, 0.07]) k.box(0.034, 0.06, 0.05, 0.15, 0.475, z, fine({ paint: 'trim', skin: 'hull', scale: 4 }));
    // A heavy head: brow, jaw with tusks, glowing eyes, a plate over the skull.
    k.at(0.07, 0.03, 0, () => {
      k.loft([[-0.1, 0.05, 0.05, 0.02], [-0.06, 0.082, 0.068, 0.016], [0.0, 0.088, 0.074], [0.05, 0.076, 0.066, -0.006], [0.085, 0.036, 0.036, -0.01]], 0, HEAD_Y, 0, tone, 12);
      k.box(0.05, 0.026, 0.13, 0.068, HEAD_Y + 0.026, 0, hide);
      k.box(0.06, 0.035, 0.1, 0.066, HEAD_Y - 0.07, 0, fine(hide));
      k.both((s) => {
        k.box(0.012, 0.016, 0.026, 0.09, HEAD_Y + 0.006, s * 0.032, { paint: 0xf0ff5a, skin: 'lamp', glow: true });
        k.limb([0.095, HEAD_Y - 0.06, s * 0.04], [0.115, HEAD_Y - 0.015, s * 0.046], 0.011, 0.002, claw, 5);
      });
      k.loft([[0.025, 0.09, 0.08, -0.012], [0.066, 0.076, 0.068, -0.014], [0.1, 0.034, 0.034, -0.016]], 0, HEAD_Y, 0, { paint: 'trim', skin: 'hull', scale: 4 }, 10);
      k.limb([-0.01, HEAD_Y + 0.09, 0], [-0.05, HEAD_Y + 0.2, 0], 0.024, 0.003, claw, 7);
    });
  });
}

// ---- Engineers: one of every faction, unarmed, with a tool box and a white hat ----

const WHITE: Look = { paint: 0xf1f0ea, skin: 'plain', scale: 3 };
/** Where an Engineer's right hand holds the tool. */
const TOOL_HAND: Spot = [0.2, 0.6, 0.1];

/** A tool box in the owner's colour, hanging from the left hand and swinging with it. */
function toolBox(k: Kit, w = 1): void {
  k.rigged(Kit.arm(0, 0.765, 0, 0.42), () => {
    const [x, z] = [0.085 * w, -0.262 * w];
    k.box(0.25, 0.105, 0.115, x, 0.3, z, { paint: 'trim', skin: 'hull', scale: 4, shade: 1.15 });
    k.block(0.25, 0.04, 0.115, 0.22, 0.05, 0, x, 0.372, z, { paint: 'trim', skin: 'plain', shade: 1.3 });
    k.box(0.256, 0.012, 0.121, x, 0.35, z, fine(GUNMETAL));
    k.both((s) => {
      k.box(0.02, 0.045, 0.014, x + s * 0.07, 0.345, z - 0.06, tiny(STEELY));
      k.rod([x + s * 0.06, 0.39, z], [x + s * 0.05, 0.425, z], 0.008, fine(STEELY));
      k.box(0.022, 0.108, 0.12, x + s * 0.117, 0.3, z, fine({ ...GUNMETAL, skin: 'hull' }));
    });
    k.pipe(0.014, 0.014, 0.12, x, 0.428, z, fine({ paint: BLACK, skin: 'webbing', scale: 8 }), 7);
    // Handles sticking out of it.
    k.limb([x - 0.05, 0.375, z + 0.03], [x - 0.13, 0.43, z + 0.035], 0.012, 0.014, fine({ paint: 0xc8402c, skin: 'plain' }), 6);
    k.box(0.07, 0.014, 0.02, x + 0.07, 0.4, z + 0.03, tiny({ ...STEELY, turn: [0, 0, 0.5] }));
  });
}

/** A white hard hat with a band in the owner's colour. */
function whiteHat(k: Kit, lamp = false): void {
  hardHat(k, WHITE, lamp);
  k.loft([[0.012, 0.0955, 0.0845], [0.03, 0.0915, 0.081]], -0.002, HEAD_Y + 0.03, 0, { paint: 'trim', skin: 'plain', shade: 1.2 }, 14);
}

/** Civil: vest and white hat, a drawing on its board in the hand, a levelling instrument with its tripod on the back. */
export function civilEngineer(k: Kit): void {
  body(k, { legs: cloth(KHAKI, 0.95), chest: cloth(0xdfe3e2), sleeves: cloth(0xdfe3e2), bare: true, gloves: LEATHER, taped: true, pads: { paint: DARK, skin: 'plain' }, boots: { paint: 0xa9743a, skin: 'leather', scale: 3 }, right: [0.19, 0.565, 0.13], swinging: -1 });
  toolBox(k);
  above(k, () => {
    vest(k, { ...cloth('body'), shade: 1.4 });
    belt(k, 1, LEATHER, [0.75, 2.3, 3.6]);
    // Hammer and trowel on the belt.
    k.rod([-0.03, 0.4, 0.165], [-0.02, 0.53, 0.155], 0.009, tiny({ paint: 0xa98455, skin: 'wood' }));
    k.box(0.06, 0.026, 0.026, -0.02, 0.535, 0.155, fine(STEELY));
    k.block(0.05, 0.075, 0.008, 0.008, 0.008, 0, 0.055, 0.42, 0.15, tiny({ ...STEELY, turn: [0, 0, PI] }));
    // The drawing: white lines on blue, clipped to a board, held where it can be read.
    k.at(0.29, 0.6, 0.035, () => {
      k.box(0.2, 0.012, 0.27, 0, 0, 0, { paint: 0xa98455, skin: 'wood', scale: 4, turn: [0, 0, -0.42] });
      k.box(0.18, 0.012, 0.245, 0.004, 0.008, 0, { paint: 0x2f6fc0, skin: 'plain', turn: [0, 0, -0.42] });
      for (const [along, across, wide, deep] of [[0.0, -0.05, 0.1, 0.006], [0.0, 0.03, 0.1, 0.006], [-0.05, -0.01, 0.006, 0.086], [0.05, -0.01, 0.006, 0.086], [0.0, -0.01, 0.006, 0.08], [0.06, 0.08, 0.03, 0.05]] as const) {
        k.box(wide, 0.006, deep, 0.007 + along * 0.913, 0.017 - along * 0.408, across, fine({ paint: 0xf2f6fa, skin: 'plain', turn: [0, 0, -0.42] }));
      }
      k.box(0.03, 0.02, 0.07, -0.085, 0.05, 0, tiny(STEELY));
    });
    // Tripod legs in yellow and wood, strapped across the back, and the instrument on top.
    k.box(0.08, 0.18, 0.19, -0.14, 0.67, 0, { paint: 0x5b5344, skin: 'cloth', scale: 3 });
    for (const [n, x] of [-0.205, -0.225, -0.205].entries()) {
      const z = (n - 1) * 0.034;
      k.rod([x, 0.42, 0.12 + z], [x, 0.98, -0.09 + z * 0.5], 0.015, { paint: n === 1 ? 0xb08a52 : HAZARD, skin: 'plain' }, 7);
      k.limb([x, 0.42, 0.12 + z], [x, 0.38, 0.135 + z], 0.016, 0.004, fine(STEELY), 6);
    }
    for (const t of [0.24, 0.72]) k.box(0.06, 0.024, 0.12, -0.21, 0.42 + 0.56 * t, 0.12 - 0.21 * t, fine({ ...WEB, turn: [0.36, 0, 0] }));
    k.tube(0.038, 0.034, 0.024, -0.212, 1.0, -0.097, fine(GUNMETAL), 9);
    k.box(0.07, 0.07, 0.06, -0.212, 1.045, -0.1, { paint: 'trim', skin: 'hull', scale: 5, shade: 1.3 });
    k.pipe(0.024, 0.028, 0.12, -0.2, 1.052, -0.1, { paint: 0x2f3236, skin: 'plain' }, 9);
    k.pipe(0.022, 0.022, 0.004, -0.139, 1.052, -0.1, tiny({ paint: 0x8fd0ff, skin: 'glass', scale: 'fit' }), 9);
    radio(k);
    face(k);
    glasses(k);
    whiteHat(k);
  });
}

/** Mechanical: boiler suit and braces, a great spanner in the hand, gas bottles and a cutting torch on the back, a welding mask pushed up. */
export function mechanicalEngineer(k: Kit): void {
  body(k, { legs: cloth('body', 0.95), chest: cloth('body', 1.05), sleeves: cloth('body', 1.05), bare: true, gloves: { ...LEATHER, paint: 0x8f6236 }, pads: LEATHER, boots: { paint: 0x3a2a20, skin: 'leather', scale: 3 }, right: TOOL_HAND, swinging: -1 });
  toolBox(k);
  above(k, () => {
    // Braces, a shirt pocket with a rule, a cog badge, a rag in the back pocket.
    k.both((s) => {
      k.limb([0.108, 0.55, s * 0.075], [0.112, 0.7, s * 0.07], 0.013, 0.013, LEATHER, 4);
      k.limb([0.112, 0.7, s * 0.07], [0.02, 0.828, s * 0.08], 0.013, 0.013, LEATHER, 4);
    });
    k.box(0.012, 0.05, 0.052, 0.112, 0.7, -0.105, fine(cloth('body', 0.85)));
    k.box(0.006, 0.07, 0.012, 0.116, 0.715, -0.115, tiny({ paint: 0xf2efe4, skin: 'plain' }));
    k.tube(0.028, 0.028, 0.01, 0.116, 0.7, 0.03, fine({ ...BRASSY, skin: 'hub', scale: 'fit', turn: [0, 0, PI / 2] }), 10);
    belt(k, 1, { ...LEATHER, paint: 0x4a3322 }, [0.8, 1.9, -0.7]);
    k.block(0.02, 0.1, 0.05, 0.02, 0.075, 0, -0.1, 0.45, 0.07, fine({ paint: 0xb33a2a, skin: 'cloth', scale: 5 }));
    // Oxygen and gas, with valves, hoses and the torch hung on the side.
    k.box(0.03, 0.16, 0.2, -0.118, 0.68, 0, { ...LEATHER, paint: 0x4a3322 });
    for (const [s, paint] of [[1, 0x2f6fae], [-1, 0x8e2f2a]] as const) {
      k.limb([-0.178, 0.55, s * 0.058], [-0.178, 0.84, s * 0.058], 0.054, 0.054, { paint, skin: 'plain', scale: 2 }, 10);
      k.tube(0.02, 0.016, 0.045, -0.178, 0.91, s * 0.058, fine(BRASSY), 8);
      k.ring(0.022, 0.006, -0.178, 0.935, s * 0.058, tiny({ paint: 0x24262a, skin: 'plain' }), 9);
      dial(k, -0.232, 0.875, s * 0.058, 0.02, [0, PI, 0]);
      hose(k, 0.01, fine({ paint, skin: 'plain' }), [-0.178, 0.91, s * 0.058], [-0.16, 0.88, 0.15 + s * 0.01], [-0.09, 0.64, 0.205 + s * 0.012], [-0.04, 0.5, 0.18 + s * 0.012]);
    }
    for (const y of [0.62, 0.77]) k.box(0.125, 0.022, 0.235, -0.178, y, 0, fine({ paint: 'trim', skin: 'plain', shade: 1.2 }));
    k.rod([-0.05, 0.53, 0.175], [-0.02, 0.36, 0.185], 0.012, fine(BRASSY));
    k.limb([-0.02, 0.36, 0.185], [0.03, 0.32, 0.187], 0.011, 0.007, tiny({ paint: COPPER, skin: 'plain' }), 6);
    // The spanner: a long flat shaft with an open jaw above and a ring below.
    k.at(0.225, 0.585, 0.105, () => {
      const lean = -0.85;
      const at = (y: number): [number, number] => [-Math.sin(lean) * y, Math.cos(lean) * y];
      const [mx, my] = at(0.07);
      k.box(0.044, 0.42, 0.022, mx, my, 0, { paint: 0xb9bec4, skin: 'plain', scale: 2, turn: [0, 0, lean] });
      const [hx, hy] = at(0.305);
      k.tube(0.062, 0.062, 0.03, hx, hy, 0, { paint: 0xc6cbd0, skin: 'plain', turn: [PI / 2, 0, 0] }, 10);
      k.both((s) => k.box(0.036, 0.085, 0.032, hx + Math.cos(lean) * s * 0.045 - Math.sin(lean) * 0.05, hy + Math.sin(lean) * s * 0.045 + Math.cos(lean) * 0.05, 0, { paint: 0xc6cbd0, skin: 'plain', turn: [0, 0, lean] }));
      const [rx, ry] = at(-0.17);
      k.ring(0.036, 0.013, rx, ry, 0, fine({ paint: 0xc6cbd0, skin: 'plain', turn: [PI / 2, 0, 0] }), 12);
    });
    face(k, 0x4a2a18);
    // A moustache; the cap; the white mask tipped up over it.
    k.box(0.014, 0.014, 0.05, 0.067, HEAD_Y - 0.032, 0, fine({ paint: 0x4a2a18, skin: 'cloth', scale: 6 }));
    k.loft([[0, 0.08, 0.074, -0.006], [0.03, 0.088, 0.082, -0.01], [0.058, 0.074, 0.07, -0.012], [0.068, 0.04, 0.04, -0.012]], 0, HEAD_Y + 0.045, 0, { ...cloth('trim'), shade: 1.2 }, 12);
    k.block(0.17, 0.05, 0.17, 0.12, 0.12, -0.012, 0.055, HEAD_Y + 0.12, 0, { ...WHITE, turn: [0, 0, 0.5] });
    k.box(0.05, 0.014, 0.1, 0.066, HEAD_Y + 0.158, 0, { paint: 0x24443a, skin: 'glass', scale: 'fit', turn: [0, 0, 0.5] });
    k.both((s) => k.tube(0.018, 0.018, 0.014, 0.0, HEAD_Y + 0.06, s * 0.088, fine({ ...GUNMETAL, turn: [PI / 2, 0, 0] }), 8));
  });
}

/** Electrical: orange gloves and harness, a tester in the hand, a reel of cable on the back, the face shield tipped up. */
export function electricalEngineer(k: Kit): void {
  const right: Spot = [0.21, 0.595, 0.1];
  body(k, { legs: cloth('trim', 1.1), chest: cloth('body', 1.1), sleeves: cloth('body', 1.1), gloves: { paint: GLOVE_ORANGE, skin: 'plain' }, taped: true, boots: { paint: 0x26221f, skin: 'leather', scale: 3 }, right, swinging: -1 });
  toolBox(k);
  above(k, () => {
    vest(k, { ...cloth(0xf0a52a), shade: 1 });
    harness(k, { paint: 'trim', skin: 'webbing', scale: 4, shade: 1.2 });
    belt(k, 1, { ...LEATHER, paint: 0x5a3c26 }, [0.8, 2.4, -0.7]);
    // Screwdrivers and pliers in the pouch.
    for (const [n, paint] of [0xc83a2a, 0xe8c22a, 0x3a6ad0].entries()) k.limb([0.055 + n * 0.014, 0.52, 0.115 - n * 0.006], [0.06 + n * 0.014, 0.575, 0.122 - n * 0.006], 0.008, 0.009, tiny({ paint, skin: 'plain' }), 5);
    // The rubber cuff of the glove.
    k.limb([0.05, 0.598, 0.185], [0.17, 0.595, 0.122], 0.05, 0.04, { paint: GLOVE_ORANGE, skin: 'plain', scale: 2 }, 8);
    // The tester: a yellow box with a lit screen, a knob and two probes on wires.
    k.at(0.265, 0.625, 0.085, () => {
      const tip: Look['turn'] = [0, 0, -0.5];
      k.box(0.15, 0.05, 0.1, 0, 0, 0, { paint: HAZARD, skin: 'plain', turn: tip });
      k.box(0.055, 0.012, 0.076, 0.043, 0.004, 0, { paint: 0x8dffc0, skin: 'lamp', glow: true, turn: tip });
      k.tube(0.022, 0.022, 0.016, -0.018, 0.034, 0, fine({ paint: BLACK, skin: 'plain', turn: tip }), 9);
      k.both((s) => {
        const wire: Look = { paint: s > 0 ? 0xc8302a : 0x1c1d20, skin: 'plain' };
        hose(k, 0.007, fine(wire), [-0.06, 0.03, s * 0.03], [-0.01, -0.07, s * 0.075], [0.09, -0.07, s * 0.06], [0.14, 0.02, s * 0.03]);
        k.limb([0.14, 0.02, s * 0.03], [0.17, 0.075, s * 0.025], 0.011, 0.009, fine(wire), 6);
        k.limb([0.17, 0.075, s * 0.025], [0.182, 0.1, s * 0.024], 0.004, 0.003, tiny(STEELY), 5);
      });
    });
    // The reel: two discs with the cable wound between them, in a frame.
    k.box(0.05, 0.22, 0.2, -0.128, 0.68, 0, { paint: 'trim', skin: 'hull', scale: 4, shade: 1.1 });
    k.both((s) => {
      k.tube(0.13, 0.13, 0.016, -0.25, 0.7, s * 0.082, { paint: 0xa98455, skin: 'wood', scale: 4, turn: [PI / 2, 0, 0] }, 14);
      k.tube(0.03, 0.03, 0.022, -0.25, 0.7, s * 0.086, fine({ ...STEELY, skin: 'hub', scale: 'fit', turn: [PI / 2, 0, 0] }), 10);
      k.rod([-0.13, 0.72, s * 0.1], [-0.25, 0.7, s * 0.1], 0.011, fine(STEELY));
    });
    for (const z of [-0.048, 0, 0.048]) k.ring(0.088, 0.027, -0.25, 0.7, z, { paint: 0xd9642a, skin: 'webbing', scale: 6, turn: [PI / 2, 0, 0] }, 14);
    hose(k, 0.011, fine({ paint: 0xd9642a, skin: 'plain' }), [-0.25, 0.81, 0.055], [-0.17, 0.83, 0.16], [-0.07, 0.6, 0.215], [-0.03, 0.47, 0.185]);
    // An insulated stick with a hook, beside the reel.
    k.rod([-0.14, 0.42, -0.12], [-0.17, 1.02, -0.125], 0.011, { paint: 0xe8c22a, skin: 'plain' }, 7);
    discsUp(k, -0.166, 0.94, -0.125, 3, 0.03, 0.024);
    k.ring(0.022, 0.007, -0.172, 1.045, -0.125, fine({ ...STEELY, turn: [PI / 2, 0, 0] }), 9);
    face(k, 0x2a211a, 0xa8764e);
    whiteHat(k, true);
    // The shield, tipped up over the hat.
    k.loft([[-0.008, 0.07, 0.092, 0.02], [0.008, 0.07, 0.092, 0.02]], 0, HEAD_Y + 0.045, 0, fine({ paint: BLACK, skin: 'plain' }), 14);
    k.block(0.13, 0.02, 0.17, 0.12, 0.15, 0.004, 0.115, HEAD_Y + 0.105, 0, { paint: 0x9fd8e2, skin: 'glass', scale: 'fit', turn: [0, 0, 0.55] });
  });
}

/** Insulator discs one above the other. */
function discsUp(k: Kit, x: number, y: number, z: number, n: number, step: number, r: number): void {
  for (let i = 0; i < n; i++) k.tube(r, r * 0.72, step * 0.6, x, y + i * step, z, { paint: 0x8a4b36, skin: 'plain', fine: i % 2 === 1 }, 9);
}

/** Chemical: white laboratory coat over the coverall, goggles and half mask, a sealant gun fed from two drums on the back. */
export function chemicalEngineer(k: Kit): void {
  const coat: Look = { paint: 0xeceeea, skin: 'cloth', scale: 2 };
  body(k, { legs: COVERALL(0.8), chest: COVERALL(), sleeves: coat, gloves: NITRILE, boots: RUBBER_BOOTS, right: TOOL_HAND, swinging: -1 });
  toolBox(k);
  above(k, () => {
    // The coat: buttoned open at the front, tails behind and at the sides, badge and pens.
    k.loft([[0.55, 0.095, 0.134, -0.014], [0.64, 0.101, 0.152, -0.012], [0.72, 0.106, 0.169, -0.01], [0.795, 0.079, 0.141, -0.01], [0.825, 0.053, 0.074, -0.008]], 0, 0, 0, coat, 14);
    k.block(0.03, 0.2, 0.27, 0.03, 0.23, 0.03, -0.112, 0.465, 0, { ...coat, turn: [0, 0, -0.03] });
    k.both((s) => {
      k.block(0.17, 0.2, 0.022, 0.15, 0.022, 0.006, -0.02, 0.465, s * 0.146, { ...coat, turn: [s * 0.08, 0, -0.04] });
      k.block(0.014, 0.19, 0.06, 0.014, 0.036, -0.008, 0.1, 0.68, s * 0.05, { ...coat, shade: 1.06, turn: [s * 0.08, 0, 0.04] });
    });
    k.box(0.01, 0.2, 0.06, 0.098, 0.66, 0, { paint: 'body', skin: 'cloth', scale: 3 });
    k.box(0.01, 0.05, 0.045, 0.106, 0.71, -0.105, fine({ paint: 'trim', skin: 'plain', shade: 1.2 }));
    for (const [n, z] of [-0.117, -0.105, -0.093].entries()) k.rod([0.112, 0.715, z], [0.112, 0.755, z], 0.004, tiny({ paint: [0xc8402c, 0x2f5d9a, 0x222222][n]!, skin: 'plain' }));
    belt(k, 1.02, { paint: 'trim', skin: 'webbing', scale: 4 }, [1.5]);
    for (const a of [0.6, 1.0]) flask(k, Math.cos(a) * 0.115, 0.485, Math.sin(a) * 0.158, 0.026, a > 0.8 ? 0xffb03a : ACID);
    meter(k, 0.115, 0.71, 0.075);
    // Two drums of sealant, resin and hardener, in a frame with a mixing valve.
    k.box(0.04, 0.26, 0.23, -0.128, 0.68, 0, { paint: 'trim', skin: 'hull', scale: 4 });
    for (const [s, paint] of [[1, 0x3aa860], [-1, 0xe0b52a]] as const) {
      k.limb([-0.2, 0.59, s * 0.062], [-0.2, 0.79, s * 0.062], 0.056, 0.056, { paint, skin: 'plain', scale: 2 }, 10);
      for (const y of [0.61, 0.77]) k.tube(0.06, 0.06, 0.02, -0.2, y, s * 0.062, fine(STEELY), 10);
      k.rod([-0.2, 0.84, s * 0.062], [-0.2, 0.885, s * 0.02], 0.01, fine(STEELY));
      k.box(0.006, 0.05, 0.05, -0.256, 0.69, s * 0.062, tiny({ paint: 0xf4f0e2, skin: 'plain', turn: [PI / 4, 0, 0] }));
    }
    k.ball(0.024, -0.2, 0.89, 0, fine(BRASSY), 1, 8);
    dial(k, -0.23, 0.9, 0, 0.022, [0, PI, 0]);
    hose(k, 0.015, { paint: 0x24262a, skin: 'ribs', scale: 14 }, [-0.2, 0.89, 0.01], [-0.17, 0.86, 0.15], [-0.07, 0.6, 0.225], [0.07, 0.5, 0.2], [0.2, 0.57, 0.1]);
    // The gun: a grip, a clear mixing tube, and a flat nozzle with a bead of sealant.
    k.box(0.09, 0.05, 0.042, 0.215, 0.645, 0.1, { paint: 'trim', skin: 'plain', shade: 1.2 });
    k.box(0.026, 0.075, 0.03, 0.195, 0.6, 0.1, fine({ ...GUNMETAL, turn: [0, 0, -0.25] }));
    k.pipe(0.022, 0.022, 0.15, 0.33, 0.65, 0.1, { paint: 0x9fe0b8, skin: 'glass', scale: 'fit' }, 9);
    for (const x of [0.28, 0.33, 0.38]) k.pipe(0.025, 0.025, 0.01, x, 0.65, 0.1, tiny(STEELY), 9);
    k.pipe(0.026, 0.008, 0.07, 0.435, 0.65, 0.1, GUNMETAL, 8);
    k.ball(0.014, 0.475, 0.648, 0.1, fine({ paint: 0x7dffb0, skin: 'lamp', glow: true }), 1, 6);
    // Goggles, half mask and hat.
    face(k, 0x2a2420);
    k.box(0.03, 0.045, 0.12, 0.066, HEAD_Y + 0.008, 0, { paint: 'trim', skin: 'plain', shade: 1.2 });
    k.box(0.01, 0.03, 0.1, 0.083, HEAD_Y + 0.008, 0, { paint: 0xa8f0ff, skin: 'glass', scale: 'fit' });
    respirator(k, 'trim', false);
    whiteHat(k);
  });
}
