import { BLACK, CONCRETE, DARK, GLASS, HAZARD, Kit, LIGHT, RUST, STEEL, type Look } from '../kit';

/** City blocks: a kerbed pavement with houses, towers, a yard or a ruin on it. Everything stays inside the block, so nothing is in the way of units. */

const WALLS = [0xa8866a, 0x9aa1a8, 0xb5ab98, 0x7f8a94, 0xa4705a, 0xc0b49a, 0x8a9a8e] as const;
const CARS = [0xb23c32, 0x3a62a0, 0xd8d5ca, 0x4c6b4a, 0xc99a34, 0x55585e] as const;

/** A small random-number maker, so that a block always looks the same. */
function dice(seed: number): (n: number) => number {
  let s = Math.imul(seed + 7, 0x6c8e9cf5);
  return (n) => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5;
    return ((s ^ (s >>> 13)) >>> 0) % n;
  };
}

export interface CityLook {
  /** What lies on the roofs. */
  roof: number;
  tree: number;
}

function streetlamp(k: Kit, x: number, z: number, turn: number): void {
  k.at(x, 0, z, () => {
    k.tube(0.045, 0.03, 1.9, 0, 0.95, 0, { paint: DARK, skin: 'plain' }, 5);
    k.rod([0, 1.88, 0], [0.5, 1.98, 0], 0.025, { paint: DARK, skin: 'plain' });
    k.box(0.26, 0.05, 0.12, 0.52, 1.96, 0, { paint: LIGHT, skin: 'lamp', glow: true });
  }, turn);
}

function car(k: Kit, x: number, z: number, turn: number, paint: number): void {
  k.at(x, 0, z, () => {
    k.block(1.15, 0.2, 0.52, 1.1, 0.5, 0, 0, 0.24, 0, { paint, skin: 'plain' });
    k.block(0.66, 0.2, 0.48, 0.42, 0.42, -0.04, -0.04, 0.43, 0, { paint: GLASS, skin: 'glass', scale: 'fit' });
    k.box(0.4, 0.03, 0.42, -0.08, 0.54, 0, { paint, skin: 'plain' });
    for (const wx of [-0.36, 0.36]) k.box(0.22, 0.2, 0.56, wx, 0.12, 0, { paint: BLACK, skin: 'plain' });
  }, turn);
}

function rooftop(k: Kit, x: number, z: number, w: number, d: number, y: number, look: CityLook, r: (n: number) => number): void {
  k.box(w - 0.1, 0.06, d - 0.1, x, y + 0.02, z, { paint: look.roof, skin: 'concrete' });
  // A low wall round the edge.
  for (const [px, pz, pw, pd] of [[0, -d / 2, w, 0.1], [0, d / 2, w, 0.1], [-w / 2, 0, 0.1, d], [w / 2, 0, 0.1, d]] as const) k.box(pw + 0.06, 0.22, pd + 0.06, x + px, y + 0.06, z + pz, { paint: 0xb9b4a8, skin: 'concrete' });
  const kind = r(5);
  if (kind < 2) {
    k.box(0.5, 0.32, 0.4, x - w * 0.2, y + 0.2, z + d * 0.15, { paint: STEEL, skin: 'vent', scale: 2 });
    k.box(0.36, 0.26, 0.36, x + w * 0.2, y + 0.16, z - d * 0.2, { paint: STEEL, skin: 'vent', scale: 2 });
  } else if (kind === 2) {
    // A water tank on legs.
    for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]] as const) k.box(0.05, 0.4, 0.05, x + lx, y + 0.2, z + lz, { paint: DARK });
    k.tube(0.32, 0.32, 0.5, x, y + 0.62, z, { paint: 0x7a5a42, skin: 'wood' }, 9);
    k.tube(0.36, 0.02, 0.22, x, y + 0.98, z, { paint: DARK, skin: 'plain' }, 9);
  } else if (kind === 3) {
    k.tube(0.03, 0.015, 1.3, x, y + 0.65, z, { paint: DARK, skin: 'plain' }, 4);
    k.box(0.5, 0.03, 0.03, x, y + 0.9, z, { paint: DARK });
    k.ball(0.05, x, y + 1.32, z, { paint: 0xff5a3a, skin: 'lamp', glow: true }, 1, 5);
  } else k.box(0.7, 0.5, 0.6, x + w * 0.1, y + 0.28, z, { paint: 0xa8a294, skin: 'concrete' });
}

/** A house or tower: a shop floor, storeys with windows, ledges and a roof. */
function house(k: Kit, x: number, z: number, w: number, d: number, tall: number, look: CityLook, r: (n: number) => number): void {
  const wall: Look = { paint: WALLS[r(WALLS.length)]!, skin: 'windows', scale: 0.55 };
  const base = 0.75;
  k.box(w, base, d, x, base / 2, z, { paint: 0x77736b, skin: 'brick' });
  // Shop windows and awnings on the street sides.
  const awning = CARS[r(CARS.length)]!;
  k.both((s) => {
    k.box(w * 0.72, 0.42, 0.05, x, 0.34, z + (s * d) / 2, { paint: GLASS, skin: 'glass', scale: 0.8 });
    k.box(0.05, 0.42, d * 0.72, x + (s * w) / 2, 0.34, z, { paint: GLASS, skin: 'glass', scale: 0.8 });
    k.box(w * 0.78, 0.05, 0.24, x, 0.62, z + s * (d / 2 + 0.1), { paint: awning, skin: 'ribs', turn: [s * 0.35, 0, 0] });
  });
  const top = tall > 5 && r(2) === 0 ? tall * 0.65 : tall;
  k.box(w - 0.12, top - base, d - 0.12, x, (top + base) / 2, z, wall);
  k.box(w + 0.02, 0.1, d + 0.02, x, base + 0.03, z, { paint: 0xb9b4a8, skin: 'concrete' });
  if (top < tall) {
    // Set back higher up.
    k.box(w + 0.02, 0.12, d + 0.02, x, top, z, { paint: 0xb9b4a8, skin: 'concrete' });
    k.box(w * 0.66, tall - top, d * 0.66, x, (tall + top) / 2, z, wall);
    rooftop(k, x, z, w * 0.66, d * 0.66, tall, look, r);
  } else rooftop(k, x, z, w - 0.12, d - 0.12, tall, look, r);
}

/** What is left of a house: broken walls round a heap of bricks. */
function ruin(k: Kit, x: number, z: number, w: number, d: number, r: (n: number) => number): void {
  const wall: Look = { paint: 0x8f7a68, skin: 'brick' };
  for (let n = 0; n < 4; n++) {
    const [lx, long, side] = [((n - 1.5) * w) / 4, w / 4, r(3) * 0.35];
    k.box(long, 0.5 + side + n * 0.22, 0.14, x + lx, (0.5 + side + n * 0.22) / 2, z - d / 2 + 0.1, wall);
    k.box(0.14, 0.4 + side + (3 - n) * 0.3, d / 4, x + w / 2 - 0.1, (0.4 + side + (3 - n) * 0.3) / 2, z + ((n - 1.5) * d) / 4, wall);
  }
  k.lump(w * 0.32, x - 0.1, 0.05, z + 0.1, { paint: 0x857060, skin: 'scrap' }, 0.55, r(9));
  k.lump(0.4, x + w * 0.2, 0.05, z - d * 0.15, { paint: CONCRETE, skin: 'concrete' }, 0.6, r(9));
  k.rod([x - 0.6, 0.1, z - 0.5], [x + 0.3, 0.9, z], 0.05, { paint: RUST, skin: 'plain' });
  k.rod([x + 0.5, 0.1, z + 0.5], [x - 0.1, 0.8, z + 0.2], 0.05, { paint: RUST, skin: 'plain' });
}

/** One block `w` by `d` tiles with its middle at (x, z), at height y. */
export function cityBlock(k: Kit, x: number, y: number, z: number, w: number, d: number, seed: number, look: CityLook): void {
  const r = dice(seed);
  k.at(x, y, z, () => {
    k.box(w - 0.1, 0.12, d - 0.1, 0, 0.05, 0, { paint: 0xb4b0a6, skin: 'concrete' });
    k.at(0, 0.1, 0, () => {
      const [iw, id] = [w - 1.3, d - 1.3];
      const kind = r(6);
      if (kind === 0) {
        // A yard: a car park with a kiosk.
        k.box(iw, 0.03, id, 0, 0.02, 0, { paint: 0x55585c, skin: 'concrete' });
        for (let n = 0; n < Math.floor(iw / 0.95); n++) {
          const cx = -iw / 2 + 0.55 + n * 0.95;
          k.box(0.05, 0.02, 1.5, cx + 0.47, 0.045, -id / 2 + 0.85, { paint: 0xe8e4d8, skin: 'plain' });
          if (r(4)) car(k, cx, -id / 2 + 0.85, Math.PI / 2 + (r(3) - 1) * 0.06, CARS[r(CARS.length)]!);
          if (r(3) === 0) car(k, cx, id / 2 - 0.85, -Math.PI / 2, CARS[r(CARS.length)]!);
        }
        house(k, iw * 0.2, 0.1, 1.5, 1.2, 1.3, look, r);
      } else if (kind === 1) {
        ruin(k, -iw / 4, 0, iw / 2 - 0.2, id - 0.4, r);
        house(k, iw / 4, 0, iw / 2 - 0.1, id, 2.2 + r(4), look, r);
      } else {
        const four = Math.min(iw, id) > 4.5;
        const [nx, nz] = four ? [2, 2] : kind % 2 ? [2, 1] : [1, 2];
        for (let q = 0; q < nx * nz; q++) {
          const [bw, bd] = [iw / nx, id / nz];
          house(k, -iw / 2 + bw * ((q % nx) + 0.5), -id / 2 + bd * (Math.floor(q / nx) + 0.5), bw - 0.14, bd - 0.14, 2 + r(7) * 0.85, look, r);
        }
      }
      // Along the kerb: lamps, trees, bins and hydrants.
      const [ex, ez] = [w / 2 - 0.32, d / 2 - 0.32];
      streetlamp(k, -ex, -ez, Math.PI * 0.75);
      streetlamp(k, ex, ez, -Math.PI / 4);
      for (const [tx, tz] of [[ex, -ez * 0.35], [-ex, ez * 0.4], [ex * 0.3, ez], [-ex * 0.4, -ez]] as const) {
        const what = r(4);
        if (what < 2) {
          k.tube(0.05, 0.04, 0.6, tx, 0.3, tz, { paint: 0x5b4636, skin: 'bark' }, 4);
          k.lump(0.32, tx, 0.86, tz, { paint: look.tree, skin: 'leaf' }, 1.1, r(9));
        } else if (what === 2) k.tube(0.1, 0.1, 0.26, tx, 0.13, tz, { paint: DARK, skin: 'ribs' }, 6);
        else k.tube(0.06, 0.05, 0.24, tx, 0.12, tz, { paint: 0xb23c32, skin: 'plain' }, 6);
      }
    });
  });
}

/** The landmark in the middle of a city: a stepped hall with a clock tower and a dome. */
export function landmark(k: Kit, x: number, y: number, z: number, w: number, d: number, look: CityLook): void {
  const stone: Look = { paint: 0xb9ad95, skin: 'concrete' };
  const windows: Look = { paint: 0xc4b89e, skin: 'windows', scale: 0.5 };
  k.at(x, y, z, () => {
    k.box(w - 0.1, 0.2, d - 0.1, 0, 0.1, 0, { paint: 0xb4b0a6, skin: 'concrete' });
    for (let n = 0; n < 3; n++) k.box(w * 0.9 - n * 0.5, 0.16, d * 0.9 - n * 0.5, 0, 0.26 + n * 0.16, 0, stone);
    k.box(w * 0.74, 2.2, d * 0.74, 0, 1.8, 0, windows);
    // Columns all round.
    for (let n = -3; n <= 3; n++) {
      k.both((s) => {
        k.tube(0.17, 0.14, 2.1, (n * w * 0.74) / 6.6, 1.7, (s * d * 0.8) / 2, stone, 7);
        k.tube(0.17, 0.14, 2.1, (s * w * 0.8) / 2, 1.7, (n * d * 0.74) / 6.6, stone, 7);
      });
    }
    k.box(w * 0.86, 0.36, d * 0.86, 0, 2.94, 0, stone);
    k.box(w * 0.78, 0.1, d * 0.78, 0, 3.15, 0, { paint: look.roof, skin: 'concrete' });
    k.box(w * 0.46, 2.4, d * 0.46, 0, 4.2, 0, windows);
    k.box(w * 0.5, 0.24, d * 0.5, 0, 5.45, 0, stone);
    k.box(w * 0.24, 3.6, d * 0.24, 0, 7.2, 0, { ...windows, scale: 0.7 });
    k.both((s) => {
      for (const [cx, cz, a] of [[0, (s * w * 0.245) / 2, 0], [(s * w * 0.245) / 2, 0, Math.PI / 2]] as const) {
        k.tube(0.72, 0.72, 0.1, cx, 8.1, cz, { paint: 0xf4ecd0, skin: 'lamp', glow: true, turn: [Math.PI / 2, 0, a], shade: 0.6 }, 18);
      }
      for (const t of [1, -1]) k.tube(0.4, 0.02, 1.0, s * w * 0.21, 6.1, t * d * 0.21, { paint: 0x5f8a7a, skin: 'ribs' }, 6);
    });
    k.box(w * 0.28, 0.26, d * 0.28, 0, 9.1, 0, stone);
    k.dome(w * 0.13, 0, 9.2, 0, { paint: 0x5f8a7a, skin: 'ribs' }, 1.1, 14);
    k.tube(0.06, 0.02, 1.4, 0, 11.4, 0, { paint: 0xc9a24a, skin: 'plain' }, 5);
  });
}

/** The sides of a bridge `w` by `d` tiles whose corner is at (x, z): girders, railings, lamps, and piers down into the water. */
export function bridgeSides(k: Kit, x: number, z: number, w: number, d: number, deep: number): void {
  const along = w >= d;
  const [long, wide] = along ? [w, d] : [d, w];
  k.at(x + w / 2, 0, z + d / 2, () => {
    k.both((s) => {
      const e = s * (wide / 2 - 0.15);
      k.box(long, 0.5, 0.3, 0, -0.18, e, { paint: 0x8f9298, skin: 'concrete' });
      k.box(long, 0.14, 0.42, 0, 0.1, e, { paint: HAZARD, skin: 'hazard', scale: 0.6 });
      for (const y of [0.42, 0.66]) k.box(long, 0.05, 0.06, 0, y, e, { paint: 0x59636c, skin: 'plain' });
      for (let n = 0; n <= Math.floor(long / 1.5); n++) k.box(0.09, 0.6, 0.09, -long / 2 + 0.05 + n * 1.5, 0.4, e, { paint: 0x59636c, skin: 'plain' });
      for (let n = 0; n <= Math.floor(long / 6); n++) {
        const px = -long / 2 + 0.6 + n * 6;
        k.block(1.0, deep + 0.4, 0.9, 0.8, 0.7, 0, px, -deep / 2 - 0.3, e, { paint: CONCRETE, skin: 'concrete' });
        streetlamp(k, px, e, s > 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    });
  }, along ? 0 : Math.PI / 2);
}
