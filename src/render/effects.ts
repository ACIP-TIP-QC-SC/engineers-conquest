import * as THREE from 'three';
import { cells, fbm, smooth } from './noise';
import filmUrl from './pictures/effects.webp';

/**
 * Fire, smoke, sparks, dust and marks on the ground. Every puff is a small picture that faces the
 * camera; the graphics chip moves it from where and when it started, so a puff costs the main
 * processor nothing after its first frame. All of them are one draw call, oldest first out.
 */

/** What a puff looks like: the layer of its picture. */
export const PUFF_SMOKE = 0;
export const PUFF_FIRE = 1;
export const PUFF_SPARK = 2;
export const PUFF_FLASH = 3;
export const PUFF_GLOW = 4;
export const PUFF_CHIP = 5;
export const PUFF_RING = 6;
const LAYERS = 7;
const SIZE = 64;

/** Most puffs at once. */
export const MAX_PUFFS = 2600;
const STRIDE = 20;

export interface Puff {
  look: number;
  /** Where it starts (tiles; y is up). */
  x: number;
  y: number;
  z: number;
  /** Tiles a second at the start. */
  vx?: number;
  vy?: number;
  vz?: number;
  /** How quickly it slows down (0: never), and how hard it is pulled down (below 0: it rises). */
  drag?: number;
  fall?: number;
  /** When it starts and how long it shows (ms). */
  start: number;
  life: number;
  /** Tiles across at the start and at the end. */
  from: number;
  to: number;
  colour: THREE.Color;
  /** The colour it goes to, when it changes. */
  then?: THREE.Color;
  /** How well it covers what is behind it (0..1). */
  cover?: number;
  /** How much light it gives instead of covering (0..1). */
  light?: number;
  /** Turns (radians a second); sparks always lie along their way. */
  spin?: number;
}

function paint(): Uint8Array {
  const px = new Uint8Array(SIZE * SIZE * 4 * LAYERS);
  const put = (layer: number, at: (u: number, v: number, r: number, a: number) => readonly [shade: number, cover: number]): void => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const [u, v] = [((x + 0.5) / SIZE) * 2 - 1, ((y + 0.5) / SIZE) * 2 - 1];
        const [shade, cover] = at(u, v, Math.hypot(u, v), Math.atan2(v, u));
        const o = (layer * SIZE * SIZE + y * SIZE + x) * 4;
        px[o] = px[o + 1] = px[o + 2] = Math.max(0, Math.min(255, shade * 255));
        px[o + 3] = Math.max(0, Math.min(255, cover * 255));
      }
    }
  };
  const round = (r: number, edge: number): number => 1 - smooth(edge, 1, r);
  put(PUFF_SMOKE, (u, v, r) => {
    const n = fbm(u * 2.2 + 9, v * 2.2 + 4, 4, 7);
    // Lit from above.
    return [0.62 + 0.3 * v + 0.35 * (n - 0.5), round(r + (n - 0.5) * 0.7, 0.25)];
  });
  put(PUFF_FIRE, (u, v, r) => {
    const n = fbm(u * 3 + 20, v * 3 + 7, 4, 21);
    const heat = round(r + (n - 0.5) * 0.9, 0.1);
    return [0.45 + heat * 0.75 * (0.6 + n * 0.6), heat];
  });
  // Bright along the middle, pointed at its tail.
  put(PUFF_SPARK, (u, v) => {
    const wide = 0.5 * (0.25 + 0.75 * smooth(-1, 0.7, u));
    const k = (1 - smooth(0, wide, Math.abs(v))) * (1 - smooth(0.7, 1, Math.abs(u)));
    return [1, k];
  });
  put(PUFF_FLASH, (_u, _v, r, a) => {
    const arms = 0.32 + 0.6 * Math.abs(Math.cos(a * 2.5 + 0.4)) ** 6 + 0.2 * Math.abs(Math.cos(a * 5.5)) ** 4;
    const k = 1 - smooth(0.1, arms, r);
    return [0.8 + 0.2 * k, k];
  });
  put(PUFF_GLOW, (_u, _v, r) => [1, (1 - smooth(0, 1, r)) ** 2]);
  put(PUFF_CHIP, (u, v, r) => {
    const k = cells(u * 1.4 + 3, v * 1.4 + 8, 3, 16)[0];
    return [0.55 + 0.45 * (v > u * 0.4 ? 1 : 0.4), r < 0.45 + k * 0.45 ? 1 : 0];
  });
  put(PUFF_RING, (u, v, r) => {
    const n = fbm(u * 4 + 2, v * 4 + 2, 3, 5);
    return [0.9, smooth(0.55, 0.86, r) * (1 - smooth(0.86, 1, r)) * (0.6 + n * 0.8)];
  });
  return px;
}

const VERTEX = /* glsl */ `
attribute vec4 aFrom;   // where, and when (s)
attribute vec4 aWay;    // speed, and life (s)
attribute vec4 aLook;   // size from, size to, picture, spin
attribute vec4 aColour; // colour, cover
attribute vec4 aThen;   // colour at the end, light
attribute vec2 aPull;   // drag, fall
uniform float uTime;
varying vec3 vUv;
varying vec4 vColour;
varying float vLight;
#include <fog_pars_vertex>
void main() {
  float t = uTime - aFrom.w;
  float p = t / aWay.w;
  if (p < 0.0 || p >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float go = aPull.x > 0.0 ? (1.0 - exp(-aPull.x * t)) / aPull.x : t;
  vec3 at = aFrom.xyz + aWay.xyz * go;
  at.y -= 0.5 * aPull.y * t * t;
  vec4 mv = viewMatrix * vec4(at, 1.0);
  // Quick to grow, then slow.
  float grown = 1.0 - (1.0 - p) * (1.0 - p);
  float size = mix(aLook.x, aLook.y, grown) * 0.5;
  vec2 q = position.xy;
  if (aLook.z > 1.5 && aLook.z < 2.5) {
    // A spark lies along its way, longer the faster it goes.
    vec3 v = aWay.xyz * exp(-aPull.x * t);
    v.y -= aPull.y * t;
    vec2 dir = (viewMatrix * vec4(v, 0.0)).xy;
    float fast = length(dir) + 1e-4;
    dir /= fast;
    q.x *= 1.0 + fast * 0.5;
    q = vec2(q.x * dir.x - q.y * dir.y, q.x * dir.y + q.y * dir.x);
  } else {
    float a = aFrom.x * 3.7 + aFrom.z * 5.1 + aFrom.w * 11.0;
    // Smoke keeps its lit side up, more or less.
    a = aLook.z < 0.5 ? sin(a) * 0.6 + aLook.w * t : a + aLook.w * t;
    q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  }
  // A ring lies flat; the others face the camera, and stand toward it so that they don't cut into the ground.
  if (aLook.z > 5.5) mv = viewMatrix * vec4(at.x + q.x * size, at.y, at.z + q.y * size, 1.0);
  else {
    mv.xy += q * size;
    mv.z += aLook.z > 2.5 && aLook.z < 4.5 ? size : min(size, 1.0) * 0.6;
  }
  gl_Position = projectionMatrix * mv;
  vUv = vec3(uv, aLook.z);
  float fade = aLook.z < 0.5 ? smoothstep(0.0, 0.12, p) * (1.0 - smoothstep(0.35, 1.0, p)) : 1.0 - smoothstep(0.5, 1.0, p);
  vColour = vec4(mix(aColour.rgb, aThen.rgb, smoothstep(0.0, 0.7, p)), aColour.a * fade);
  vLight = aThen.a;
}
`;
const FRAGMENT = /* glsl */ `
uniform mediump sampler2DArray uPictures;
varying vec3 vUv;
varying vec4 vColour;
varying float vLight;
void main() {
  vec4 s = texture(uPictures, vec3(vUv.xy, floor(vUv.z + 0.5)));
  float a = s.a * vColour.a;
  if (a < 0.01) discard;
  // Covering what is behind it, or adding light to it, or between the two.
  gl_FragColor = vec4(vColour.rgb * s.rgb, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vLight));
}
`;

/** Marks on the ground: where something burned, and where vehicles drove. */
export const MARK_SCORCH = 0;
export const MARK_TREADS = 1;
export const MARK_TYRES = 2;
const MAX_MARKS = 1400;
const MARK_FADE = 0.3;

const MARK_VERTEX = /* glsl */ `
attribute vec4 aAt;    // x, y, z, when (s)
attribute vec4 aLie;   // half length along x and z, half width, picture
attribute vec4 aSlope; // slope along x and z, life (s), strength
uniform float uTime;
varying vec3 vUv;
varying float vFade;
void main() {
  float p = (uTime - aAt.w) / aSlope.z;
  if (p < 0.0 || p >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 side = normalize(vec2(-aLie.y, aLie.x)) * aLie.z;
  vec2 d = aLie.xy * position.x + side * position.y;
  vec3 at = vec3(aAt.x + d.x, aAt.y + 0.045 + dot(d, aSlope.xy), aAt.z + d.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  // Over the ground, whatever its shape.
  gl_Position.z -= 0.0006 * gl_Position.w;
  vUv = vec3(uv, aLie.w);
  vFade = aSlope.w * (1.0 - smoothstep(${(1 - MARK_FADE).toFixed(1)}, 1.0, p));
}
`;
const MARK_FRAGMENT = /* glsl */ `
uniform mediump sampler2DArray uPictures;
varying vec3 vUv;
varying float vFade;
void main() {
  vec4 s = texture(uPictures, vec3(vUv.xy, floor(vUv.z + 0.5)));
  gl_FragColor = vec4(s.rgb, s.a * vFade);
}
`;

function paintMarks(): Uint8Array {
  const px = new Uint8Array(SIZE * SIZE * 4 * 3);
  const put = (layer: number, at: (u: number, v: number) => readonly [shade: number, cover: number]): void => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const [shade, cover] = at((x + 0.5) / SIZE, (y + 0.5) / SIZE);
        const o = (layer * SIZE * SIZE + y * SIZE + x) * 4;
        px[o] = Math.min(255, shade * 34);
        px[o + 1] = Math.min(255, shade * 28);
        px[o + 2] = Math.min(255, shade * 24);
        px[o + 3] = Math.max(0, Math.min(255, cover * 255));
      }
    }
  };
  put(MARK_SCORCH, (u, v) => {
    const [x, y] = [u * 2 - 1, v * 2 - 1];
    const n = fbm(x * 3 + 5, y * 3 + 11, 4, 31);
    const rays = fbm(Math.atan2(y, x) * 2.4 + 20, 3, 3, 13);
    const r = Math.hypot(x, y) + (n - 0.5) * 0.35 + (rays - 0.5) * 0.45;
    return [0.6 + n * 0.8, 0.8 * (1 - smooth(0.25, 0.92, r)) * (1 - smooth(0.85, 1, Math.hypot(x, y)))];
  });
  const strip = (v: number, middle: number, half: number): number => 1 - smooth(half * 0.75, half, Math.abs(v - middle));
  put(MARK_TREADS, (u, v) => {
    const bars = 0.45 + 0.55 * smooth(-0.2, 0.3, Math.sin(u * Math.PI * 2 * 6));
    return [1, 0.5 * bars * Math.max(strip(v, 0.17, 0.15), strip(v, 0.83, 0.15))];
  });
  put(MARK_TYRES, (u, v) => {
    const n = 0.7 + 0.3 * Math.sin(u * Math.PI * 2 * 10 + v * 40);
    return [1, 0.4 * n * Math.max(strip(v, 0.15, 0.09), strip(v, 0.85, 0.09))];
  });
  return px;
}

/**
 * Moving pictures: explosions, splashes and lightning, 16 frames each, from one sheet made by
 * scripts/make_effects.py. These are its rows.
 */
export const FILM_BLAST = 0;
export const FILM_FUEL = 1;
export const FILM_WRECK = 2;
export const FILM_BURST = 3;
export const FILM_TOXIC = 4;
export const FILM_SPLASH = 5;
export const FILM_STATIC = 6;
export const FILM_PULSE = 7;
export const FILM_MUZZLE = 8;
export const FILM_FLAMES = 9;
export const FILM_LIGHTNING = 10;
export const FILM_SHRAPNEL = 11;
const FILM_ROWS = 12;
const FILM_FRAMES = 16;
/** Most of them at once. */
const MAX_FILMS = 420;

export interface Film {
  look: number;
  /** The middle of its lower edge (tiles; y is up); of the whole when it is `flat` or `along`. */
  x: number;
  y: number;
  z: number;
  /** Tiles across. */
  size: number;
  start: number;
  life: number;
  colour?: THREE.Color;
  /** How much light it gives instead of covering (0..1). */
  light?: number;
  cover?: number;
  /** Lies on the ground. */
  flat?: boolean;
  /** Points along this way over the ground, starting at (x, y, z). */
  along?: readonly [dx: number, dz: number];
  /** Rises this many tiles while it plays. */
  rise?: number;
}

const FILM_VERTEX = /* glsl */ `
attribute vec4 aAt;   // where, and when (s)
attribute vec4 aHow;  // size, life (s), row, 0 stands / 1 flat / 2 along
attribute vec4 aTint; // colour, cover
attribute vec4 aMore; // light, rise, way over the ground
uniform float uTime;
varying vec4 vUv; // of this frame and of the next
varying float vMix;
varying vec4 vTint;
varying float vLight;
void main() {
  float p = (uTime - aAt.w) / aHow.y;
  if (p < 0.0 || p >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float size = aHow.x * 0.5;
  vec3 at = aAt.xyz + vec3(0.0, aMore.y * p, 0.0);
  vec4 mv;
  if (aHow.w > 1.5) {
    vec2 dir = (viewMatrix * vec4(aMore.z, 0.0, aMore.w, 0.0)).xy;
    dir /= length(dir) + 1e-4;
    vec2 q = vec2(position.x + 0.9, position.y);
    mv = viewMatrix * vec4(at, 1.0);
    mv.xy += vec2(q.x * dir.x - q.y * dir.y, q.x * dir.y + q.y * dir.x) * size;
    mv.z += size * 0.5;
  } else if (aHow.w > 0.5) {
    mv = viewMatrix * vec4(at.x + position.x * size, at.y, at.z - position.y * size, 1.0);
  } else {
    mv = viewMatrix * vec4(at, 1.0);
    // Half of them mirrored.
    float side = fract(aAt.x * 7.3 + aAt.z * 3.1 + aAt.w * 5.7) < 0.5 ? -1.0 : 1.0;
    mv.xy += vec2(position.x * side, position.y + 0.8) * size;
    mv.z += min(size, 2.2) * 0.7;
  }
  gl_Position = projectionMatrix * mv;
  // Fast at first, slower as it burns out.
  float f = (1.0 - (1.0 - p) * (1.0 - p)) * ${(FILM_FRAMES - 1).toFixed(1)};
  // Flames go on at one pace.
  if (abs(aHow.z - ${FILM_FLAMES.toFixed(1)}) < 0.5) f = p * ${(FILM_FRAMES - 1).toFixed(1)};
  float here = floor(f);
  vMix = f - here;
  float next = min(here + 1.0, ${(FILM_FRAMES - 1).toFixed(1)});
  float v = 1.0 - (aHow.z + 1.0 - uv.y) / ${FILM_ROWS.toFixed(1)};
  vUv = vec4((here + uv.x) / ${FILM_FRAMES.toFixed(1)}, v, (next + uv.x) / ${FILM_FRAMES.toFixed(1)}, v);
  vTint = vec4(aTint.rgb, aTint.a * (1.0 - smoothstep(0.55, 1.0, p)) * smoothstep(0.0, 0.04, p));
  // It lights up while it is hot, and covers once it is smoke.
  vLight = aMore.x * (1.0 - smoothstep(0.1, 0.6, p));
}
`;
const FILM_FRAGMENT = /* glsl */ `
uniform sampler2D uPictures;
varying vec4 vUv;
varying float vMix;
varying vec4 vTint;
varying float vLight;
void main() {
  // The colours are already multiplied by how much they cover.
  vec4 s = mix(texture2D(uPictures, vUv.xy), texture2D(uPictures, vUv.zw), vMix) * vTint.a;
  if (s.a < 0.01) discard;
  gl_FragColor = vec4(s.rgb * vTint.rgb * (1.0 + vLight * 0.35), s.a * (1.0 - vLight * 0.5));
}
`;

/** The sheet of moving pictures. It may come in after the game starts: until then there is nothing to see. */
function film(): THREE.Texture {
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const t = new THREE.Texture();
  t.source = blank.source;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.premultiplyAlpha = true;
  return t;
}

function pictures(px: Uint8Array, layers: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(px, SIZE, SIZE, layers);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** A square drawn many times, each with its own values, written into round and round. */
class Pool {
  readonly mesh: THREE.Mesh;
  readonly time = { value: 0 };
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  readonly values: Float32Array;
  private at = 0;
  private filled = 0;
  /** When the last of them is over (s). */
  private until = 0;
  private fresh = 0;

  constructor(
    private readonly room: number,
    private readonly stride: number,
    parts: readonly (readonly [name: string, size: number])[],
    vertex: string,
    fragment: string,
    texture: THREE.Texture,
    blending: Partial<THREE.ShaderMaterialParameters>,
  ) {
    const g = new THREE.InstancedBufferGeometry();
    const square = new THREE.PlaneGeometry(2, 2);
    g.index = square.index;
    g.setAttribute('position', square.getAttribute('position'));
    g.setAttribute('uv', square.getAttribute('uv'));
    this.values = new Float32Array(room * stride);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.values, stride).setUsage(THREE.DynamicDrawUsage);
    let o = 0;
    for (const [name, size] of parts) {
      g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, size, o));
      o += size;
    }
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: { uTime: this.time, uPictures: { value: texture } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...blending }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Room for one more, over by `ends` (s): where its values start. The oldest makes way. */
  next(ends: number): number {
    const o = this.at * this.stride;
    this.at = (this.at + 1) % this.room;
    this.filled = Math.min(this.room, this.filled + 1);
    this.until = Math.max(this.until, ends);
    this.fresh++;
    return o;
  }

  draw(now: number): void {
    this.time.value = now;
    this.mesh.visible = now < this.until;
    if (!this.mesh.visible && this.fresh === 0) {
      this.at = 0;
      this.filled = 0;
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.filled;
    if (this.fresh === 0) return;
    const b = this.buffer;
    b.clearUpdateRanges();
    if (this.fresh < this.room) {
      // Only what is new goes to the graphics chip.
      const first = (this.at - this.fresh + this.room) % this.room;
      const end = Math.min(this.room, first + this.fresh);
      b.addUpdateRange(first * this.stride, (end - first) * this.stride);
      if (first + this.fresh > this.room) b.addUpdateRange(0, (first + this.fresh - this.room) * this.stride);
    }
    b.needsUpdate = true;
    this.fresh = 0;
  }

  clear(): void {
    this.at = 0;
    this.filled = 0;
    this.until = 0;
    this.fresh = 0;
  }

  /** How many are kept, seen or over. */
  get count(): number {
    return this.filled;
  }
}

export class Effects {
  private readonly puffs: Pool;
  private readonly marks: Pool;
  private readonly films: Pool;
  /** Times are kept from here, so that they stay exact after hours. */
  private zero = -1;

  constructor(
    scene: THREE.Scene,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.puffs = new Pool(MAX_PUFFS, STRIDE + 2, [['aFrom', 4], ['aWay', 4], ['aLook', 4], ['aColour', 4], ['aThen', 4], ['aPull', 2]], VERTEX.replace('#include <fog_pars_vertex>\n', ''), FRAGMENT, pictures(paint(), LAYERS), {
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.marks = new Pool(MAX_MARKS, 12, [['aAt', 4], ['aLie', 4], ['aSlope', 4]], MARK_VERTEX, MARK_FRAGMENT, pictures(paintMarks(), 3), {});
    // Marks lie under everything else that is see-through.
    this.marks.mesh.renderOrder = -1;
    const sheet = film();
    const ready = new THREE.ImageBitmapLoader();
    ready.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' });
    ready.load(filmUrl, (image) => {
      sheet.dispose();
      sheet.image = image;
      sheet.needsUpdate = true;
      this.filmReady = true;
    });
    this.films = new Pool(MAX_FILMS, 16, [['aAt', 4], ['aHow', 4], ['aTint', 4], ['aMore', 4]], FILM_VERTEX, FILM_FRAGMENT, sheet, {
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    // Smoke, sparks and flying pieces go over the moving pictures.
    scene.add(this.marks.mesh, this.films.mesh, this.puffs.mesh);
  }

  /** Whether the sheet of moving pictures is in. Until then none are played. */
  filmReady = false;

  private seconds(ms: number): number {
    if (this.zero < 0) this.zero = ms;
    return (ms - this.zero) / 1000;
  }

  add(p: Puff): void {
    const start = this.seconds(p.start);
    const life = p.life / 1000;
    const o = this.puffs.next(start + life);
    const c = p.colour;
    const e = p.then ?? c;
    const v = this.puffs.values;
    v[o] = p.x;
    v[o + 1] = p.y;
    v[o + 2] = p.z;
    v[o + 3] = start;
    v[o + 4] = p.vx ?? 0;
    v[o + 5] = p.vy ?? 0;
    v[o + 6] = p.vz ?? 0;
    v[o + 7] = life;
    v[o + 8] = p.from;
    v[o + 9] = p.to;
    v[o + 10] = p.look;
    v[o + 11] = p.spin ?? 0;
    v[o + 12] = c.r;
    v[o + 13] = c.g;
    v[o + 14] = c.b;
    v[o + 15] = p.cover ?? 1;
    v[o + 16] = e.r;
    v[o + 17] = e.g;
    v[o + 18] = e.b;
    v[o + 19] = p.light ?? 0;
    v[o + 20] = p.drag ?? 0;
    v[o + 21] = p.fall ?? 0;
  }

  /** Plays one of the moving pictures. */
  play(p: Film): void {
    if (!this.filmReady) return;
    const start = this.seconds(p.start);
    const o = this.films.next(start + p.life / 1000);
    const c = p.colour;
    this.films.values.set(
      [p.x, p.y, p.z, start, p.size, p.life / 1000, p.look, p.along ? 2 : p.flat ? 1 : 0, c?.r ?? 1, c?.g ?? 1, c?.b ?? 1, p.cover ?? 1, p.light ?? 0, p.rise ?? 0, p.along?.[0] ?? 0, p.along?.[1] ?? 0],
      o,
    );
  }

  /** A mark on the ground, `long` by `wide` tiles, its length along (dx, dz), for `life` ms. */
  mark(look: number, x: number, z: number, dx: number, dz: number, long: number, wide: number, start: number, life: number, strength = 1): void {
    const from = this.seconds(start);
    const o = this.marks.next(from + life / 1000);
    const l = (long / 2) / (Math.hypot(dx, dz) || 1);
    this.marks.values.set(
      [x, this.heightAt(x, z), z, from, dx * l, dz * l, wide / 2, look, this.heightAt(x + 0.5, z) - this.heightAt(x - 0.5, z), this.heightAt(x, z + 0.5) - this.heightAt(x, z - 0.5), life / 1000, strength],
      o,
    );
  }

  draw(now: number): void {
    const t = this.seconds(now);
    this.films.draw(t);
    this.puffs.draw(t);
    this.marks.draw(t);
  }

  clear(): void {
    this.puffs.clear();
    this.films.clear();
    this.marks.clear();
    this.zero = -1;
  }

  /** Puffs and marks kept now. */
  get counts(): [number, number] {
    return [this.puffs.count, this.marks.count];
  }
}
