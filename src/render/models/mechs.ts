import { BLACK, BRASS, DARK, GLASS, KNEE, Kit, LIGHT, RUST, STEEL, type Look, type Paint } from '../kit';

/**
 * The walking machines: heavy plates over pistons and round joints, with heat showing through their vents.
 * `base` holds what turns with the hull and `top` what turns with the guns, as in units.ts.
 */

const PI = Math.PI;
type Spot = readonly [number, number, number];
const recoil = { rig: Kit.recoil };
const HEAT = 0xff9a3a;

const armour = (paint: Paint = 'body', shade = 1): Look => ({ paint, skin: 'hull', scale: 2.2, shade });
const FRAME: Look = { paint: DARK, skin: 'hull', scale: 3 };
const ROD: Look = { paint: 0xc4c8cc, skin: 'plain' };
const HUB: Look = { paint: BRASS, skin: 'hub', scale: 'fit' };
const fine = (look: Look): Look => ({ ...look, fine: true });
const tiny = (look: Look): Look => ({ ...look, tiny: true });

/** A cylinder with a bright rod coming out of it. */
function piston(k: Kit, a: Spot, b: Spot, r: number, look: Look = {}): void {
  const at = (t: number): Spot => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  k.rod(a, at(0.58), r, { paint: BLACK, skin: 'plain', ...look }, 7);
  k.rod(at(0.55), b, r * 0.52, { ...ROD, ...look }, 6);
  k.rod(at(0.52), at(0.6), r * 1.25, tiny({ paint: BRASS, skin: 'plain', ...look }), 7);
}

/** A round joint across z, with a cog face on both sides. */
function joint(k: Kit, x: number, y: number, z: number, r: number, wide: number, look: Look = {}): void {
  k.tube(r, r, wide, x, y, z, { ...FRAME, skin: 'plain', turn: [PI / 2, 0, 0], ...look }, 12);
  k.both((s) => k.tube(r * 0.82, r * 0.7, 0.03, x, y, z + (s * wide) / 2, { ...HUB, turn: [PI / 2, 0, 0], ...look }, 12));
}

/** A vent with heat glowing behind its slats: `n` of them, across z. */
function hotVent(k: Kit, x: number, y: number, z: number, tall: number, wide: number, n: number, side: 1 | -1): void {
  k.box(0.02, tall, wide, x, y, z, { paint: HEAT, skin: 'lamp', glow: true, shade: 0.85 });
  for (let i = 0; i < n; i++) k.box(0.05, (tall / n) * 0.55, wide * 1.04, x + side * 0.012, y - tall / 2 + ((i + 0.5) * tall) / n, z, fine({ ...FRAME, turn: [0, 0, side * 0.35] }));
}

/** One of a pair of legs that bend at the knee. `size` 1 is the Strider's. */
function leg(k: Kit, s: 1 | -1, hip: number, z: number, size: number, reach: number): void {
  const phase = s > 0 ? 0 : 1;
  const knee = hip * KNEE;
  const at = s * z;
  const u = size;
  k.rigged(Kit.thigh(0, hip, phase, reach), () => {
    joint(k, 0, hip, at, 0.115 * u, 0.17 * u);
    k.rod([0, hip, at], [0.03 * u, knee, at], 0.062 * u, FRAME);
    // Thigh plates, in front and outside.
    k.block(0.2 * u, (hip - knee) * 0.78, 0.22 * u, 0.26 * u, 0.24 * u, 0.02 * u, 0.055 * u, (hip + knee) / 2 + 0.005 * u, at, armour());
    k.block(0.13 * u, (hip - knee) * 0.5, 0.03, 0.17 * u, 0.03, 0, 0.05 * u, (hip + knee) / 2 + 0.02 * u, at + s * 0.125 * u, fine(armour('trim')));
    piston(k, [-0.11 * u, hip - 0.03 * u, at], [-0.075 * u, knee + 0.02 * u, at], 0.032 * u);
  });
  k.rigged(Kit.shin(0, hip, phase, reach), () => {
    joint(k, 0.025 * u, knee, at, 0.088 * u, 0.2 * u);
    // A knee guard, and a shin that widens like a boot.
    k.block(0.07 * u, 0.17 * u, 0.2 * u, 0.05 * u, 0.13 * u, -0.02 * u, 0.115 * u, knee + 0.015 * u, at, armour('trim'));
    k.block(0.23 * u, knee * 0.66, 0.25 * u, 0.16 * u, 0.17 * u, 0.01 * u, 0.02 * u, knee * 0.5, at, armour('body', 0.96));
    k.box(0.03 * u, knee * 0.34, 0.1 * u, 0.128 * u, knee * 0.5, at, fine({ paint: DARK, skin: 'vent', scale: 5 / u }));
    piston(k, [-0.1 * u, knee * 0.78, at], [-0.13 * u, 0.06 * u, at], 0.028 * u);
    // The foot: a sole, two toes with steel tips, a heel.
    k.block(0.34 * u, 0.085 * u, 0.3 * u, 0.22 * u, 0.2 * u, -0.02 * u, 0.0, 0.06 * u, at, FRAME);
    k.both((t) => {
      k.block(0.19 * u, 0.09 * u, 0.12 * u, 0.09 * u, 0.09 * u, -0.05 * u, 0.24 * u, 0.045 * u, at + t * 0.082 * u, armour('body', 0.9));
      k.block(0.07 * u, 0.05 * u, 0.1 * u, 0.03 * u, 0.08 * u, -0.02 * u, 0.345 * u, 0.026 * u, at + t * 0.082 * u, fine({ paint: STEEL, skin: 'plain' }));
    });
    k.block(0.13 * u, 0.075 * u, 0.15 * u, 0.07 * u, 0.12 * u, 0.03 * u, -0.215 * u, 0.04 * u, at, armour('body', 0.9));
  });
}

/** Several barrels in a ring, with a jacket: a rotary cannon along +x from `x`. */
function rotary(k: Kit, x: number, y: number, z: number, long: number, r: number, n = 5): void {
  k.pipe(r * 1.35, r * 1.35, long * 0.3, x + long * 0.13, y, z, { paint: BLACK, skin: 'plain', ...recoil }, 10);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    k.pipe(r * 0.3, r * 0.3, long * 0.8, x + long * 0.6, y + Math.cos(a) * r * 0.72, z + Math.sin(a) * r * 0.72, { paint: 0x3a3d42, skin: 'plain', ...recoil }, 6);
  }
  for (const t of [0.55, 0.9]) k.pipe(r * 1.12, r * 1.12, long * 0.07, x + long * t, y, z, { paint: t > 0.8 ? STEEL : BRASS, skin: 'plain', ...recoil }, 10);
}

export const strider = {
  base(k: Kit): void {
    k.both((s) => leg(k, s, 0.66, 0.27, 1, 0.45));
    k.rigged(Kit.torso(0.66, 0.45), () => {
      k.block(0.34, 0.2, 0.34, 0.26, 0.42, 0, 0, 0.68, 0, FRAME);
      k.block(0.1, 0.16, 0.24, 0.06, 0.18, -0.02, 0.18, 0.65, 0, fine(armour('trim')));
      k.tube(0.17, 0.15, 0.07, 0, 0.8, 0, { paint: STEEL, skin: 'plain' }, 12);
    });
  },
  top(k: Kit): void {
    k.rigged(Kit.torso(0.66, 0.45), () => {
      // A cockpit like a clenched jaw: chin, canopy between two frames, a brow over it.
      k.block(0.62, 0.22, 0.52, 0.7, 0.58, 0.02, 0, 0.93, 0, armour());
      k.block(0.56, 0.17, 0.56, 0.3, 0.4, -0.07, 0.0, 1.12, 0, armour());
      k.block(0.13, 0.15, 0.34, 0.03, 0.28, -0.08, 0.375, 0.93, 0, armour('trim'));
      k.block(0.05, 0.16, 0.36, 0.05, 0.26, -0.12, 0.27, 1.13, 0, { paint: 0xffb85a, skin: 'glass', scale: 'fit' });
      k.both((s) => k.rod([0.33, 1.05, s * 0.17], [0.19, 1.21, s * 0.12], 0.018, fine(FRAME)));
      k.block(0.26, 0.05, 0.42, 0.2, 0.34, -0.03, 0.12, 1.225, 0, armour('trim'));
      k.box(0.03, 0.03, 0.2, 0.43, 0.86, 0, fine({ paint: LIGHT, skin: 'lamp', glow: true }));
      // The engine on its back with hot vents and two pipes.
      k.block(0.24, 0.32, 0.46, 0.18, 0.36, 0.02, -0.4, 1.0, 0, FRAME);
      hotVent(k, -0.525, 0.98, 0, 0.18, 0.3, 4, -1);
      k.both((s) => {
        k.rod([-0.38, 1.12, s * 0.15], [-0.44, 1.34, s * 0.17], 0.034, { paint: STEEL, skin: 'plain' }, 7);
        k.rod([-0.435, 1.3, s * 0.168], [-0.45, 1.37, s * 0.172], 0.045, fine({ paint: BLACK, skin: 'plain' }), 7);
        // Shoulders: a joint, a plate over it, and a gun pod.
        k.rod([0, 1.02, s * 0.26], [0, 1.0, s * 0.42], 0.06, FRAME, 8);
        k.block(0.36, 0.1, 0.2, 0.26, 0.14, 0, 0, 1.16, s * 0.4, armour('trim'));
        k.block(0.4, 0.2, 0.17, 0.32, 0.15, 0, 0.02, 0.98, s * 0.42, armour('body', 0.9));
        k.box(0.16, 0.12, 0.05, -0.05, 0.96, s * 0.525, fine({ paint: DARK, skin: 'grate', scale: 5 }));
        rotary(k, 0.2, 0.96, s * 0.42, 0.42, 0.055, 5);
        k.box(0.1, 0.14, 0.1, 0.0, 0.83, s * 0.42, fine({ paint: BRASS, skin: 'ribs', scale: 5 }));
      });
      k.rod([-0.3, 1.18, 0.14], [-0.4, 1.66, 0.16], 0.01, fine({ paint: BLACK, skin: 'plain' }));
      k.box(0.09, 0.08, 0.1, 0.05, 1.29, -0.13, fine({ paint: BLACK, skin: 'plain' }));
      k.box(0.01, 0.05, 0.06, 0.1, 1.29, -0.13, tiny({ paint: 0xff4a2a, skin: 'lamp', glow: true }));
    });
  },
};

export const colossusWalker = {
  base(k: Kit): void {
    k.both((s) => leg(k, s, 1.28, 0.52, 1.95, 0.45));
    k.rigged(Kit.torso(1.28, 0.45), () => {
      k.block(0.72, 0.36, 0.72, 0.6, 0.96, 0, 0, 1.34, 0, FRAME);
      k.block(0.16, 0.42, 0.42, 0.12, 0.6, 0.02, 0.38, 1.28, 0, armour('trim'));
      k.block(0.14, 0.36, 0.36, 0.1, 0.5, -0.02, -0.38, 1.28, 0, armour());
      k.tube(0.06, 0.06, 0.05, 0.47, 1.34, 0, fine({ ...HUB, turn: [0, 0, PI / 2] }), 12);
      k.tube(0.36, 0.34, 0.14, 0, 1.56, 0, { paint: STEEL, skin: 'ribs', scale: 4 }, 16);
    });
  },
  top(k: Kit): void {
    k.rigged(Kit.torso(1.28, 0.45), () => {
      // The chest: a wide wedge with a furnace in the middle, collar, and belly plates.
      k.block(0.78, 0.26, 0.72, 1.02, 0.96, 0.02, 0, 1.72, 0, FRAME);
      k.block(1.06, 0.52, 1.0, 0.92, 1.14, -0.04, 0, 2.08, 0, armour());
      k.block(0.9, 0.2, 1.1, 0.62, 0.72, -0.06, -0.04, 2.44, 0, armour());
      k.both((s) => k.block(0.16, 0.42, 0.36, 0.08, 0.42, -0.04, 0.56, 2.1, s * 0.31, armour('trim')));
      k.tube(0.125, 0.125, 0.12, 0.54, 2.04, 0, { ...FRAME, turn: [0, 0, PI / 2] }, 14);
      k.tube(0.09, 0.09, 0.14, 0.545, 2.04, 0, { paint: HEAT, skin: 'lamp', glow: true, turn: [0, 0, PI / 2] }, 12);
      for (const a of [0, PI / 3, -PI / 3]) k.box(0.17, 0.02, 0.2, 0.54, 2.04, 0, fine({ ...FRAME, turn: [a, 0, 0] }));
      k.block(0.12, 0.2, 0.5, 0.06, 0.4, -0.03, 0.5, 1.76, 0, armour('body', 0.88));
      // A small low head with one long eye.
      k.block(0.34, 0.2, 0.36, 0.26, 0.28, -0.03, 0.42, 2.5, 0, armour('trim'));
      k.box(0.04, 0.05, 0.28, 0.585, 2.49, 0, { paint: 0xffc23a, skin: 'lamp', glow: true });
      k.block(0.14, 0.05, 0.4, 0.1, 0.32, -0.02, 0.55, 2.555, 0, FRAME);
      k.block(0.1, 0.09, 0.24, 0.05, 0.18, -0.03, 0.58, 2.41, 0, fine(FRAME));
      // The boiler on its back: two drums, hot vents, four stacks.
      k.block(0.34, 0.74, 0.86, 0.26, 0.7, 0.02, -0.62, 2.06, 0, FRAME);
      hotVent(k, -0.8, 1.94, 0, 0.32, 0.5, 5, -1);
      k.both((s) => {
        k.limb([-0.68, 1.82, s * 0.37], [-0.68, 2.3, s * 0.37], 0.105, 0.105, { paint: BRASS, skin: 'panel', scale: 3 }, 10);
        for (const [x, tall] of [[-0.54, 0.44], [-0.7, 0.34]] as const) {
          k.tube(0.06, 0.055, tall, x, 2.44 + tall / 2, s * 0.2, { paint: STEEL, skin: 'plain' }, 8);
          k.tube(0.08, 0.08, 0.09, x, 2.42 + tall, s * 0.2, fine({ paint: BLACK, skin: 'plain' }), 8);
        }
        // Shoulders: a great round joint, layered plates with rivets, a hand rail.
        k.tube(0.17, 0.17, 0.22, 0, 2.2, s * 0.62, { ...FRAME, turn: [PI / 2, 0, 0] }, 12);
        k.block(0.78, 0.2, 0.46, 0.6, 0.32, 0, -0.02, 2.46, s * 0.8, armour('trim'));
        k.block(0.86, 0.26, 0.12, 0.74, 0.1, 0, -0.02, 2.32, s * 1.01, armour('trim', 0.92));
        k.box(0.5, 0.05, 0.24, -0.02, 2.585, s * 0.8, fine(FRAME));
        // Arms ending in cannons, with pistons along them.
        k.block(0.3, 0.5, 0.26, 0.24, 0.24, 0, 0, 2.0, s * 0.82, FRAME);
        joint(k, 0, 1.78, s * 0.82, 0.15, 0.34);
        k.block(0.74, 0.38, 0.38, 0.62, 0.32, 0, 0.2, 1.76, s * 0.82, armour());
        k.block(0.42, 0.08, 0.3, 0.34, 0.24, 0, 0.22, 1.98, s * 0.82, fine(armour('trim')));
        k.box(0.32, 0.18, 0.04, 0.12, 1.76, s * 1.02, fine({ paint: DARK, skin: 'vent', scale: 3 }));
        k.pipe(0.12, 0.11, 0.86, 0.96, 1.76, s * 0.82, { paint: 0x34373c, skin: 'plain', ...recoil }, 12);
        k.pipe(0.15, 0.15, 0.24, 0.68, 1.76, s * 0.82, { paint: BRASS, skin: 'plain', ...recoil }, 12);
        k.pipe(0.165, 0.165, 0.2, 1.34, 1.76, s * 0.82, { paint: STEEL, skin: 'vent', scale: 3, ...recoil }, 10);
        k.pipe(0.09, 0.09, 0.01, 1.446, 1.76, s * 0.82, fine({ paint: BLACK, skin: 'plain', ...recoil }), 10);
        piston(k, [-0.06, 2.14, s * 0.97], [0.36, 1.88, s * 0.97], 0.045);
        // Flak guns beside the head.
        k.box(0.28, 0.14, 0.14, -0.08, 2.63, s * 0.36, armour('body', 0.85));
        k.both((t) => k.pipe(0.028, 0.028, 0.62, 0.14, 2.84, s * 0.36 + t * 0.036, { paint: BLACK, skin: 'plain', turn: [0, 0, 0.75] }, 7));
        k.both((t) => k.pipe(0.04, 0.04, 0.06, 0.36, 3.045, s * 0.36 + t * 0.036, tiny({ paint: STEEL, skin: 'plain', turn: [0, 0, 0.75] }), 7));
        k.box(0.03, 0.05, 0.09, 0.62, 2.3, s * 0.4, fine({ paint: LIGHT, skin: 'lamp', glow: true }));
      });
      k.rod([-0.42, 2.5, 0], [-0.5, 3.2, 0.02], 0.014, fine({ paint: BLACK, skin: 'plain' }));
    });
  },
};

/** One leg of a many-legged machine: out from the body, down to a broad foot. */
function spiderLeg(k: Kit, x: number, hip: number, z: number, knee: Spot, foot: Spot, thick: number, phase: number, reach: number): void {
  const s = Math.sign(foot[2]);
  k.rigged(Kit.leg(x, hip, phase, reach), () => {
    k.ball(thick * 1.7, x, hip, z, FRAME, 1, 9);
    k.limb([x, hip, z], knee, thick * 1.25, thick, armour('body', 0.92), 8);
    k.block(0.17, 0.07, 0.24, 0.12, 0.18, 0, (x + knee[0]) / 2, (hip + knee[1]) / 2 + thick * 1.1, (z + knee[2]) / 2, armour('trim'));
    joint(k, knee[0], knee[1], knee[2], thick * 1.6, thick * 2.6);
    k.limb(knee, [foot[0], 0.12, foot[2]], thick, thick * 0.62, { paint: STEEL, skin: 'plain' }, 8);
    k.block(0.13, (knee[1] - 0.1) * 0.55, 0.06, 0.16, 0.05, 0, (knee[0] + foot[0]) / 2, knee[1] * 0.62, (knee[2] + foot[2]) / 2 + s * thick * 1.1, armour());
    piston(k, [x + 0.05, hip + 0.06, z + s * 0.08], [knee[0] + 0.04, knee[1] - 0.12, knee[2]], thick * 0.42);
    k.tube(thick * 2.1, thick * 1.1, 0.09, foot[0], 0.045, foot[2], FRAME, 8);
    for (const a of [0.6, 2.7, 4.7]) k.box(0.08, 0.035, 0.05, foot[0] + Math.cos(a) * thick * 2.2, 0.018, foot[2] + Math.sin(a) * thick * 2.2, fine({ paint: STEEL, skin: 'plain', turn: [0, -a, 0] }));
  });
}

export const hammerfallWalker = {
  base(k: Kit): void {
    for (const [i, x] of [-0.36, 0.36].entries()) {
      k.both((s) => spiderLeg(k, x * 0.7, 0.66, s * 0.26, [x * 1.7, 0.82, s * 0.56], [x * 2.05, 0, s * 0.72], 0.07, (i + (s > 0 ? 0 : 1)) % 2, 0.3));
    }
    k.block(1.0, 0.2, 0.52, 0.84, 0.64, 0, 0, 0.62, 0, FRAME);
    k.block(0.86, 0.14, 0.62, 0.7, 0.5, 0, 0, 0.78, 0, armour());
    k.both((s) => k.box(0.03, 0.05, 0.09, 0.5, 0.66, s * 0.15, fine({ paint: LIGHT, skin: 'lamp', glow: true })));
    hotVent(k, -0.49, 0.64, 0, 0.1, 0.3, 3, -1);
  },
  top(k: Kit): void {
    k.tube(0.32, 0.28, 0.1, 0, 0.89, 0, { paint: 'trim', skin: 'hub', scale: 'fit' }, 14);
    k.both((s) => {
      // Cheeks that hold the mortar, with a toothed arc to raise it.
      k.block(0.46, 0.46, 0.09, 0.24, 0.09, 0, -0.02, 1.14, s * 0.26, armour());
      k.block(0.3, 0.24, 0.04, 0.16, 0.04, 0, -0.02, 1.14, s * 0.325, fine(armour('trim')));
      joint(k, -0.02, 1.26, s * 0.3, 0.09, 0.1);
      piston(k, [0.24, 0.95, s * 0.17], [0.34, 1.32, s * 0.15], 0.034);
    });
    const up = [0, 0, 0.62] as const;
    const along = (t: number): [number, number] => [-0.13 + Math.cos(0.62) * t, 1.09 + Math.sin(0.62) * t];
    const part = (t: number, r0: number, r1: number, long: number, look: Look, sides = 14): void => {
      const [x, y] = along(t);
      k.pipe(r0, r1, long, x, y, 0, { ...look, turn: up, ...recoil }, sides);
    };
    part(0.1, 0.215, 0.215, 0.34, FRAME);
    part(-0.09, 0.12, 0.2, 0.08, fine({ paint: BRASS, skin: 'plain' }));
    part(0.56, 0.175, 0.155, 0.72, armour('body', 0.8));
    for (const t of [0.34, 0.56, 0.78]) part(t, 0.195, 0.195, 0.05, fine({ paint: BRASS, skin: 'plain' }));
    part(0.98, 0.2, 0.215, 0.17, { paint: BRASS, skin: 'plain' });
    part(1.068, 0.15, 0.15, 0.01, { paint: BLACK, skin: 'plain' });
    // The breech block, a loading rack with shells, and a small crane.
    k.block(0.3, 0.3, 0.46, 0.2, 0.36, 0.02, -0.42, 1.0, 0, FRAME);
    for (const z of [-0.14, 0, 0.14]) {
      k.tube(0.055, 0.055, 0.18, -0.46, 1.2, z, { paint: BRASS, skin: 'plain' }, 8);
      k.tube(0.055, 0.012, 0.1, -0.46, 1.34, z, fine({ paint: 0xb0402c, skin: 'plain' }), 8);
    }
    k.rod([-0.3, 0.95, -0.3], [-0.3, 1.5, -0.3], 0.03, fine({ paint: STEEL, skin: 'plain' }));
    k.rod([-0.3, 1.48, -0.3], [-0.5, 1.56, -0.05], 0.025, fine({ paint: STEEL, skin: 'plain' }));
  },
};

export const scrapCrawler = {
  base(k: Kit): void {
    for (const [i, x] of [-0.6, 0.02, 0.62].entries()) {
      k.both((s) => spiderLeg(k, x, 0.62, s * 0.42, [x + 0.05, 0.8, s * 0.8], [x + 0.02, 0, s * 0.94], 0.055, (i + (s > 0 ? 0 : 1)) % 2, 0.32));
    }
    k.block(1.75, 0.26, 0.72, 1.6, 0.86, 0, 0, 0.6, 0, FRAME);
    k.block(1.6, 0.1, 0.88, 1.5, 0.8, 0, 0, 0.76, 0, armour());
    // The bin, open on top, with a rim, ribs and its load.
    k.block(1.0, 0.46, 0.86, 1.14, 1.12, 0, -0.32, 1.02, 0, { ...armour(), skin: 'ribs', scale: 1.4 });
    k.box(1.02, 0.07, 1.0, -0.32, 1.22, 0, { paint: RUST, skin: 'scrap', scale: 1.3 });
    for (const [n, [x, z, r]] of ([[-0.6, 0.2, 0.17], [-0.2, -0.22, 0.19], [-0.05, 0.25, 0.14], [-0.62, -0.25, 0.15]] as const).entries()) k.lump(r, x, 1.25, z, { paint: n % 2 ? STEEL : RUST, skin: 'scrap', scale: 2 }, 0.7, n);
    k.both((s) => {
      k.box(1.18, 0.08, 0.07, -0.32, 1.26, s * 0.57, { paint: 'trim', skin: 'plain' });
      for (const x of [-0.75, -0.32, 0.1]) k.box(0.07, 0.42, 0.05, x, 1.02, s * 0.53, fine({ ...armour('trim'), turn: [s * 0.27, 0, 0] }));
    });
    k.box(0.07, 0.08, 1.18, -0.92, 1.26, 0, { paint: 'trim', skin: 'plain' });
    // The cab, its roof light, stack and hot vent.
    k.block(0.5, 0.42, 0.62, 0.32, 0.5, -0.06, 0.6, 1.0, 0, armour());
    k.block(0.04, 0.24, 0.5, 0.04, 0.4, -0.1, 0.835, 1.02, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
    k.box(0.04, 0.26, 0.04, 0.84, 1.02, 0, fine({ ...armour(), turn: [0, 0, 0.36] }));
    k.block(0.42, 0.05, 0.6, 0.36, 0.52, -0.02, 0.54, 1.23, 0, armour('trim'));
    k.tube(0.045, 0.035, 0.08, 0.55, 1.3, 0, fine({ paint: 0xffa020, skin: 'lamp', glow: true }), 8);
    k.both((s) => {
      k.box(0.05, 0.08, 0.12, 0.87, 0.74, s * 0.28, fine({ paint: LIGHT, skin: 'lamp', glow: true }));
      // Arms with pistons, and the jaws of the scoop.
      k.limb([0.76, 0.66, s * 0.26], [1.12, 0.42, s * 0.3], 0.055, 0.045, armour('trim'), 7);
      piston(k, [0.82, 0.8, s * 0.2], [1.12, 0.46, s * 0.22], 0.03);
      k.block(0.34, 0.3, 0.05, 0.16, 0.05, -0.08, 1.16, 0.2, s * 0.42, FRAME);
    });
    k.block(0.12, 0.32, 0.86, 0.08, 0.86, -0.1, 1.08, 0.2, 0, FRAME);
    k.block(0.3, 0.05, 0.86, 0.24, 0.86, -0.02, 1.18, 0.05, 0, { paint: STEEL, skin: 'plain' });
    for (const z of [-0.36, -0.18, 0, 0.18, 0.36]) k.block(0.12, 0.05, 0.08, 0.02, 0.05, 0.03, 1.36, 0.05, z, fine({ paint: STEEL, skin: 'plain' }));
    k.tube(0.05, 0.05, 0.42, 0.26, 1.3, 0.38, { paint: STEEL, skin: 'plain' }, 8);
    k.tube(0.068, 0.068, 0.08, 0.26, 1.53, 0.38, fine({ paint: BLACK, skin: 'plain' }), 8);
    hotVent(k, -0.92, 0.62, 0, 0.12, 0.4, 3, -1);
  },
};
