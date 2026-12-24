import * as THREE from 'three';

/**
 * The surfaces of all models, painted by the app when it starts: one square picture for
 * each kind of surface, all in one texture, so that a whole model is one draw call.
 * They are grey, because the model's own colours come from its faces; the fourth
 * channel says how much the surface shines. One picture covers one tile, and repeats.
 * A second texture holds the bumps, worked out from how light and dark each picture is.
 */

export const SKIN = {
  plain: 0,
  panel: 1,
  hazard: 2,
  track: 3,
  vent: 4,
  glass: 5,
  ribs: 6,
  concrete: 7,
  brick: 8,
  hub: 9,
  windows: 10,
  wood: 11,
  grate: 12,
  scrap: 13,
  cloth: 14,
  lamp: 15,
  leaf: 16,
  bark: 17,
  flesh: 18,
  leather: 19,
  webbing: 20,
  tape: 21,
  hull: 22,
  plaster: 23,
} as const;
export type Skin = keyof typeof SKIN;

/** The pictures are laid out on a square of SIZE, and painted DOTS across. */
const SIZE = 128;
const DOTS = 256;

/** How much each surface shines, 0 to 255. */
const SHINE: Record<Skin, number> = {
  plain: 90,
  panel: 130,
  hazard: 70,
  track: 60,
  vent: 90,
  glass: 255,
  ribs: 110,
  concrete: 12,
  brick: 10,
  hub: 110,
  windows: 200,
  wood: 10,
  grate: 90,
  scrap: 120,
  cloth: 8,
  lamp: 255,
  leaf: 6,
  bark: 4,
  flesh: 34,
  leather: 46,
  webbing: 12,
  tape: 210,
  hull: 120,
  plaster: 10,
};

/** How strongly each surface's light and dark show as bumps; below 0, the dark parts stand out. */
const BUMP: Record<Skin, number> = {
  plain: 0.5,
  panel: 1.6,
  hazard: 0.15,
  track: 1.5,
  vent: 1.8,
  glass: 0,
  ribs: 1.6,
  concrete: 1.2,
  brick: 1.6,
  hub: 1.2,
  windows: 1.2,
  wood: 1.2,
  grate: 1.5,
  scrap: 2,
  cloth: 1.5,
  lamp: 0,
  leaf: 1.6,
  bark: 1.6,
  flesh: 0.6,
  leather: 1.4,
  webbing: 1.4,
  tape: 0.4,
  hull: 1.5,
  plaster: 1,
};

/** Always the same pictures: a small random-number maker of its own. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

type Pen = CanvasRenderingContext2D;

const grey = (v: number, a = 1): string => `rgba(${v},${v},${v},${a})`;

/** Uneven patches and scratches, wrapped round the edges so that the picture repeats. */
function grime(g: Pen, r: () => number, patches: number, dark: number): void {
  for (let k = 0; k < patches; k++) {
    const [x, y, size] = [r() * SIZE, r() * SIZE, 6 + r() * 26];
    g.fillStyle = r() < 0.6 ? `rgba(0,0,0,${dark * r()})` : `rgba(255,255,255,${dark * 0.8 * r()})`;
    for (const dx of [-SIZE, 0, SIZE]) {
      for (const dy of [-SIZE, 0, SIZE]) {
        g.beginPath();
        g.ellipse(x + dx, y + dy, size, size * 0.6, 1, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

/** A plate with a bright upper and left edge, a dark lower and right one, and rivets in its corners. */
function plate(g: Pen, x: number, y: number, w: number, h: number, rivets: boolean): void {
  g.fillStyle = grey(0, 0.62);
  g.fillRect(x, y, w, 2);
  g.fillRect(x, y, 2, h);
  g.fillStyle = grey(255, 0.55);
  g.fillRect(x + 2, y + 2, w - 3, 1.5);
  g.fillRect(x + 2, y + 2, 1.5, h - 3);
  g.fillStyle = grey(0, 0.22);
  g.fillRect(x + 2, y + h - 3, w - 3, 3);
  if (!rivets) return;
  for (const [px, py] of [[7, 7], [w - 6, 7], [7, h - 7], [w - 6, h - 7]] as const) {
    g.fillStyle = grey(0, 0.5);
    g.beginPath();
    g.arc(x + px + 0.8, y + py + 0.8, 2.4, 0, 7);
    g.fill();
    g.fillStyle = grey(255, 0.7);
    g.beginPath();
    g.arc(x + px, y + py, 1.6, 0, 7);
    g.fill();
  }
}

/** Thin scratches down to bright metal. */
function scratches(g: Pen, r: () => number, n: number): void {
  for (let k = 0; k < n; k++) {
    const [x, y, a, long] = [r() * SIZE, r() * SIZE, r() * 6.28, 3 + r() * 10];
    g.strokeStyle = grey(r() < 0.75 ? 255 : 30, 0.2 + r() * 0.35);
    g.lineWidth = 0.5 + r() * 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * long, y + Math.sin(a) * long);
    g.stroke();
  }
}

/** Paint chipped off along the edges of a plate. */
function worn(g: Pen, r: () => number, x: number, y: number, w: number, h: number): void {
  for (let k = 0; k < (w + h) / 5; k++) {
    const along = r();
    const [px, py] = r() < 0.5 ? [x + along * w, r() < 0.6 ? y + 2 : y + h - 3] : [r() < 0.6 ? x + 2 : x + w - 3, y + along * h];
    g.fillStyle = r() < 0.65 ? grey(255, 0.6) : grey(60, 0.45);
    g.beginPath();
    g.ellipse(px, py, 0.6 + r() * 2.2, 0.5 + r() * 1.1, r() * 3, 0, 7);
    g.fill();
  }
}

/** Dirt that ran down. */
function runs(g: Pen, r: () => number, n: number): void {
  for (let k = 0; k < n; k++) {
    const [x, y, long] = [r() * SIZE, r() * SIZE, 10 + r() * 26];
    const f = g.createLinearGradient(0, y, 0, y - long);
    f.addColorStop(0, 'rgba(40,24,10,0.3)');
    f.addColorStop(1, 'rgba(40,24,10,0)');
    g.fillStyle = f;
    g.fillRect(x, y - long, 1 + r() * 2.4, long);
  }
}

function bolt(g: Pen, x: number, y: number): void {
  g.fillStyle = grey(0, 0.5);
  g.beginPath();
  g.arc(x + 0.7, y + 0.7, 2, 0, 7);
  g.fill();
  g.fillStyle = grey(255, 0.65);
  g.beginPath();
  g.arc(x, y, 1.4, 0, 7);
  g.fill();
}

/** Threads crossing, `each` units apart. */
function weave(g: Pen, each: number, strong: number): void {
  for (let k = 0; k < SIZE; k += each) {
    g.fillStyle = grey(0, strong);
    g.fillRect(k, 0, each / 3, SIZE);
    g.fillStyle = grey(0, strong * 0.8);
    g.fillRect(0, k, SIZE, each / 3);
  }
}

const PAINT: Record<Skin, (g: Pen, r: () => number) => void> = {
  plain: (g, r) => {
    grime(g, r, 26, 0.13);
    scratches(g, r, 14);
  },
  panel: (g, r) => {
    grime(g, r, 26, 0.13);
    for (const [x, y, w, h] of [[0, 0, 76, 56], [76, 0, 52, 88], [0, 56, 44, 72], [44, 56, 32, 72], [76, 88, 52, 40]] as const) {
      plate(g, x, y, w, h, w > 40);
      worn(g, r, x, y, w, h);
    }
    // A small grille and a cover in two of the plates.
    for (let k = 0; k < 5; k++) {
      g.fillStyle = grey(20, 0.7);
      g.fillRect(88, 30 + k * 6, 28, 3);
      g.fillStyle = grey(255, 0.35);
      g.fillRect(88, 33 + k * 6, 28, 1);
    }
    g.strokeStyle = grey(0, 0.45);
    g.lineWidth = 1.2;
    g.strokeRect(12, 74, 20, 26);
    runs(g, r, 12);
    scratches(g, r, 18);
  },
  hazard: (g, r) => {
    g.fillStyle = grey(26);
    for (let k = -4; k < 8; k++) {
      g.beginPath();
      g.moveTo(k * 32, 0);
      g.lineTo(k * 32 + 16, 0);
      g.lineTo(k * 32 + 16 - SIZE, SIZE);
      g.lineTo(k * 32 - SIZE, SIZE);
      g.fill();
    }
    grime(g, r, 14, 0.12);
  },
  track: (g, r) => {
    g.fillStyle = grey(105);
    g.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < 8; k++) {
      const x = k * 16;
      g.fillStyle = grey(20);
      g.fillRect(x, 0, 4, SIZE);
      g.fillStyle = grey(215);
      g.fillRect(x + 5, 6, 4, SIZE - 12);
      g.fillStyle = grey(60);
      g.fillRect(x + 11, 0, 3, SIZE);
    }
    grime(g, r, 14, 0.25);
  },
  vent: (g) => {
    for (let k = 0; k < 8; k++) {
      g.fillStyle = grey(25);
      g.fillRect(0, k * 16, SIZE, 8);
      g.fillStyle = grey(255);
      g.fillRect(0, k * 16 + 9, SIZE, 3);
    }
  },
  glass: (g) => {
    const f = g.createLinearGradient(0, 0, SIZE, SIZE);
    f.addColorStop(0, grey(255));
    f.addColorStop(0.4, grey(150));
    f.addColorStop(0.45, grey(240));
    f.addColorStop(0.55, grey(120));
    f.addColorStop(1, grey(190));
    g.fillStyle = f;
    g.fillRect(0, 0, SIZE, SIZE);
  },
  ribs: (g, r) => {
    for (let k = 0; k < 8; k++) {
      const f = g.createLinearGradient(k * 16, 0, k * 16 + 16, 0);
      f.addColorStop(0, grey(95));
      f.addColorStop(0.3, grey(255));
      f.addColorStop(0.7, grey(205));
      f.addColorStop(1, grey(95));
      g.fillStyle = f;
      g.fillRect(k * 16, 0, 16, SIZE);
    }
    grime(g, r, 14, 0.16);
  },
  concrete: (g, r) => {
    g.fillStyle = grey(222);
    g.fillRect(0, 0, SIZE, SIZE);
    grime(g, r, 60, 0.1);
    for (let k = 0; k < 500; k++) {
      g.fillStyle = grey(r() < 0.5 ? 60 : 255, 0.18);
      g.fillRect(r() * SIZE, r() * SIZE, 1.5, 1.5);
    }
    g.fillStyle = grey(0, 0.38);
    g.fillRect(0, 0, SIZE, 2);
    g.fillRect(0, 0, 2, SIZE);
    for (const [x, y] of [[32, 32], [96, 32], [32, 96], [96, 96]] as const) {
      g.beginPath();
      g.arc(x, y, 3, 0, 7);
      g.fill();
    }
  },
  brick: (g, r) => {
    g.fillStyle = grey(140);
    g.fillRect(0, 0, SIZE, SIZE);
    for (let row = 0; row < 8; row++) {
      for (let k = -1; k < 4; k++) {
        g.fillStyle = grey(190 + r() * 60);
        g.fillRect(k * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
      }
    }
    grime(g, r, 20, 0.12);
  },
  hub: (g) => {
    const disc = (radius: number, v: number): void => {
      g.fillStyle = grey(v);
      g.beginPath();
      g.arc(SIZE / 2, SIZE / 2, radius, 0, 7);
      g.fill();
    };
    disc(SIZE, 45);
    disc(44, 120);
    disc(40, 235);
    disc(30, 170);
    for (let k = 0; k < 6; k++) {
      g.fillStyle = grey(40);
      g.beginPath();
      g.arc(SIZE / 2 + Math.cos(k * 1.047) * 24, SIZE / 2 + Math.sin(k * 1.047) * 24, 6, 0, 7);
      g.fill();
    }
    disc(12, 250);
    disc(6, 90);
  },
  windows: (g, r) => {
    g.fillStyle = grey(205);
    g.fillRect(0, 0, SIZE, SIZE);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        g.fillStyle = grey(110);
        g.fillRect(x * 32 + 5, y * 32 + 5, 22, 22);
        const v = 25 + r() * 60;
        g.fillStyle = r() < 0.2 ? '#ffdf9a' : `rgb(${v},${v + 14},${v + 30})`;
        g.fillRect(x * 32 + 7, y * 32 + 7, 18, 18);
        g.fillStyle = grey(205);
        g.fillRect(x * 32 + 15, y * 32 + 7, 2, 18);
      }
      g.fillStyle = grey(0, 0.25);
      g.fillRect(0, y * 32, SIZE, 2);
    }
  },
  wood: (g, r) => {
    for (let k = 0; k < 4; k++) {
      g.fillStyle = grey(180 + r() * 60);
      g.fillRect(0, k * 32, SIZE, 30);
      g.fillStyle = grey(40);
      g.fillRect(0, k * 32 + 30, SIZE, 2);
      for (let n = 0; n < 9; n++) {
        g.fillStyle = grey(70, 0.3);
        g.fillRect(r() * SIZE, k * 32 + r() * 29, 20 + r() * 50, 1);
      }
    }
    g.fillStyle = grey(110);
    for (const x of [0, 118]) g.fillRect(x, 0, 10, SIZE);
  },
  grate: (g) => {
    g.fillStyle = grey(45);
    g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = grey(225);
    for (let k = 0; k < 8; k++) {
      g.fillRect(k * 16, 0, 5, SIZE);
      g.fillRect(0, k * 16, SIZE, 5);
    }
  },
  scrap: (g, r) => {
    g.fillStyle = grey(80);
    g.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < 90; k++) {
      g.save();
      g.translate(r() * SIZE, r() * SIZE);
      g.rotate(r() * 3);
      const v = 90 + r() * 150;
      g.fillStyle = r() < 0.3 ? `rgb(${v},${v * 0.66},${v * 0.42})` : grey(v);
      g.fillRect(-9, -4, 8 + r() * 14, 4 + r() * 8);
      g.fillStyle = grey(0, 0.4);
      g.fillRect(-9, 3, 18, 2);
      g.restore();
    }
  },
  cloth: (g, r) => {
    g.fillStyle = grey(226);
    g.fillRect(0, 0, SIZE, SIZE);
    // Folds: soft dark and light bands, bent.
    for (let k = 0; k < 15; k++) {
      const [x, y, long, lean] = [r() * SIZE, r() * SIZE, 26 + r() * 50, (r() - 0.5) * 60];
      for (const [off, v, a] of [[0, 0, 0.17], [3, 255, 0.24]] as const) {
        g.strokeStyle = grey(v, a);
        g.lineWidth = 4 + r() * 3;
        g.lineCap = 'round';
        for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) {
          g.beginPath();
          g.moveTo(x + dx + off, y + dy);
          g.quadraticCurveTo(x + dx + off + long * 0.5, y + dy + lean, x + dx + off + long, y + dy + lean * 0.4);
          g.stroke();
        }
      }
    }
    weave(g, 2, 0.1);
    grime(g, r, 24, 0.12);
  },
  lamp: () => {},
  leaf: (g, r) => {
    g.fillStyle = grey(120);
    g.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < 620; k++) {
      g.save();
      g.translate(r() * SIZE, r() * SIZE);
      g.rotate(r() * 6.28);
      const v = 90 + r() * 165;
      g.fillStyle = `rgb(${v * 0.96},${v},${v * 0.82})`;
      g.beginPath();
      g.ellipse(0, 0, 7, 3, 0, 0, 7);
      g.fill();
      g.restore();
    }
  },
  flesh: (g, r) => {
    g.fillStyle = grey(236);
    g.fillRect(0, 0, SIZE, SIZE);
    grime(g, r, 40, 0.07);
  },
  leather: (g, r) => {
    g.fillStyle = grey(200);
    g.fillRect(0, 0, SIZE, SIZE);
    grime(g, r, 50, 0.2);
    for (let k = 0; k < 420; k++) {
      g.fillStyle = grey(r() < 0.5 ? 40 : 255, 0.14);
      g.fillRect(r() * SIZE, r() * SIZE, 1 + r() * 3, 1);
    }
    // Stitches along the edges.
    g.fillStyle = grey(255, 0.55);
    for (let k = 0; k < 32; k++) for (const e of [4, 122]) {
      g.fillRect(k * 4, e, 2.4, 1.2);
      g.fillRect(e, k * 4, 1.2, 2.4);
    }
  },
  webbing: (g, r) => {
    g.fillStyle = grey(205);
    g.fillRect(0, 0, SIZE, SIZE);
    weave(g, 4, 0.3);
    grime(g, r, 20, 0.14);
  },
  // Reflective tape: tiny diamonds.
  tape: (g) => {
    g.fillStyle = grey(236);
    g.fillRect(0, 0, SIZE, SIZE);
    g.strokeStyle = grey(150, 0.6);
    g.lineWidth = 1;
    for (let k = -SIZE; k < SIZE * 2; k += 8) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + SIZE, SIZE);
      g.moveTo(k + SIZE, 0);
      g.lineTo(k, SIZE);
      g.stroke();
    }
  },
  // Painted armour: large plates, weld seams, bolts, and paint worn off at the edges.
  hull: (g, r) => {
    grime(g, r, 34, 0.15);
    for (const [x, y, w, h] of [[0, 0, 128, 70], [0, 70, 72, 58], [72, 70, 56, 58]] as const) {
      plate(g, x, y, w, h, false);
      worn(g, r, x, y, w, h);
      for (let k = 12; k < w - 4; k += 14) bolt(g, x + k, y + 7);
    }
    g.strokeStyle = grey(0, 0.4);
    g.lineWidth = 1.2;
    g.strokeRect(20, 22, 40, 28);
    g.strokeRect(84, 86, 30, 26);
    for (const [x, y] of [[23, 25], [57, 25], [23, 47], [57, 47]] as const) bolt(g, x, y);
    runs(g, r, 16);
    scratches(g, r, 26);
  },
  plaster: (g, r) => {
    g.fillStyle = grey(228);
    g.fillRect(0, 0, SIZE, SIZE);
    grime(g, r, 50, 0.08);
    for (let k = 0; k < 1100; k++) {
      g.fillStyle = grey(r() < 0.5 ? 70 : 255, 0.16);
      g.fillRect(r() * SIZE, r() * SIZE, 1.2, 1.2);
    }
    runs(g, r, 10);
  },
  bark: (g, r) => {
    g.fillStyle = grey(150);
    g.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < 90; k++) {
      g.fillStyle = grey(r() < 0.5 ? 60 : 230, 0.5);
      g.fillRect(r() * SIZE, r() * SIZE - 20, 2 + r() * 4, 20 + r() * 50);
    }
  },
};

let made: { colours: THREE.DataArrayTexture; bumps: THREE.DataArrayTexture } | null = null;

/** The texture with all surfaces. */
export function skins(): THREE.DataArrayTexture {
  return (made ??= make()).colours;
}

/** How the surfaces tilt, in red and green: 0.5 is flat. */
export function bumps(): THREE.DataArrayTexture {
  return (made ??= make()).bumps;
}

/** Paints both, the first time one is asked for. */
function make(): { colours: THREE.DataArrayTexture; bumps: THREE.DataArrayTexture } {
  const names = Object.keys(SKIN) as Skin[];
  const each = DOTS * DOTS;
  const data = new Uint8Array(each * 4 * names.length);
  const tilt = new Uint8Array(each * 2 * names.length);
  const canvas = document.createElement('canvas');
  canvas.width = DOTS;
  canvas.height = DOTS;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const clamp = (v: number): number => Math.max(0, Math.min(255, v));
  names.forEach((name, layer) => {
    g.setTransform(DOTS / SIZE, 0, 0, DOTS / SIZE, 0, 0);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, SIZE, SIZE);
    PAINT[name](g, dice(layer * 77 + 5));
    const px = g.getImageData(0, 0, DOTS, DOTS).data;
    const high = (x: number, y: number): number => px[(((y + DOTS) % DOTS) * DOTS + ((x + DOTS) % DOTS)) * 4]!;
    const strong = BUMP[name] * 0.55;
    for (let y = 0; y < DOTS; y++) {
      for (let x = 0; x < DOTS; x++) {
        const o = (layer * each + y * DOTS + x) * 2;
        tilt[o] = clamp(128 + (high(x - 1, y) - high(x + 1, y)) * strong);
        tilt[o + 1] = clamp(128 + (high(x, y - 1) - high(x, y + 1)) * strong);
      }
    }
    // Dark seams shine less than the plates between them.
    for (let k = 0; k < px.length; k += 4) px[k + 3] = (SHINE[name] * (90 + px[k]!)) / 345;
    data.set(px, layer * each * 4);
  });
  const texture = (from: Uint8Array, format: THREE.PixelFormat): THREE.DataArrayTexture => {
    const t = new THREE.DataArrayTexture(from, DOTS, DOTS, names.length);
    t.format = format as THREE.DataArrayTexture['format'];
    t.type = THREE.UnsignedByteType;
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  return { colours: texture(data, THREE.RGBAFormat), bumps: texture(tilt, THREE.RGFormat) };
}
