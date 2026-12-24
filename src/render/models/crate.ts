import { DARK, type Kit, STEEL } from '../kit';

/** A supply crate: boards in a frame, with steel corners and a painted nut on the lid. */
export function crateModel(k: Kit): void {
  const board = 0xb98a4e;
  const beam = 0x8a6234;
  k.box(1.0, 0.84, 1.0, 0, 0.5, 0, { paint: board, skin: 'wood', scale: 1.2 });
  for (const y of [0.1, 0.9]) {
    k.both((s) => {
      k.box(1.14, 0.14, 0.12, 0, y, s * 0.51, { paint: beam, skin: 'wood' });
      k.box(0.12, 0.14, 1.14, s * 0.51, y, 0, { paint: beam, skin: 'wood' });
    });
  }
  k.both((s) =>
    k.both((t) => {
      k.box(0.13, 0.8, 0.13, s * 0.5, 0.5, t * 0.5, { paint: beam, skin: 'wood' });
      k.box(0.2, 0.2, 0.2, s * 0.49, 0.89, t * 0.49, { paint: STEEL, skin: 'plain' });
    }),
  );
  // A slanted board on each side.
  k.both((s) => k.box(1.1, 0.12, 0.05, 0, 0.5, s * 0.52, { paint: beam, skin: 'wood', turn: [0, 0, 0.62 * s] }));
  k.tube(0.32, 0.32, 0.06, 0, 0.94, 0, { paint: 0xffc93c, skin: 'plain', glow: true }, 6);
  k.tube(0.14, 0.14, 0.08, 0, 0.95, 0, { paint: DARK, skin: 'plain' }, 8);
}

/** The parachute over it, its lines meeting at the lid. */
export function chuteModel(k: Kit): void {
  k.dome(1.9, 0, 3.0, 0, { paint: 0xe8742c, skin: 'ribs' }, 0.62, 12);
  k.ring(1.86, 0.07, 0, 3.0, 0, { paint: 0xf4efe2, skin: 'plain' });
  for (let n = 0; n < 6; n++) {
    const a = (n / 6) * Math.PI * 2;
    k.rod([Math.cos(a) * 1.84, 3.0, Math.sin(a) * 1.84], [Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3], 0.018, { paint: 0xf4efe2, skin: 'plain' });
  }
}
