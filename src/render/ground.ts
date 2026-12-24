import * as THREE from 'three';
import { kitTime } from './kit';
import { cells, fbm, noise } from './noise';

/**
 * The ground's surfaces. A painted picture of the whole map gives the colours, a second one says
 * which surface lies where, and close-up pictures of each surface (grass, sand or snow, stone,
 * paving, water) give the detail and the small bumps that catch the light.
 */

/** Close-up pictures: which is which in the texture. The first four are what the ground is made of. */
const LAYERS = ['turf', 'grain', 'stone', 'paved', 'water'] as const;
export type Layer = (typeof LAYERS)[number];
export const TURF = 0;
export const GRAIN = 1;
export const STONE = 2;
export const PAVED = 3;

const SIZE = 512;
/** How many tiles one close-up picture covers. */
const COVERS = 8;

/** Height (0..1) at each dot of a close-up, and how bright it is there (0.5 is the ground's own colour). */
const SURFACE: Record<Layer, (u: number, v: number) => [height: number, light: number]> = {
  turf: (u, v) => {
    // The soil between the blades; the blades themselves are laid on it by sow().
    const clump = fbm(u * 9, v * 9, 3, 11, 9);
    const soil = noise(u * 128, v * 128, 12, 128);
    return [clump * 0.3 + soil * 0.1, 0.3 + clump * 0.14 + soil * 0.08];
  },
  grain: (u, v) => {
    const drift = fbm(u * 6, v * 6, 4, 21, 6);
    // Ripples left by the wind, broken up and fading in and out.
    const wave = Math.sin((v * 26 + drift * 4.5 + Math.sin(u * 6.2832) * 0.5) * 6.2832) * 0.5 + 0.5;
    const here = Math.max(0, Math.min(1, noise(u * 7, v * 7, 23, 7) * 2.4 - 0.7));
    const speck = noise(u * 256, v * 256, 25, 256);
    // Small stones and crumbs, half buried.
    const [near, , id] = cells(u * 26, v * 26, 27, 26);
    const crumb = id > 0.8 ? Math.max(0, 1 - near * (4.4 - id)) : 0;
    return [drift * 0.45 + wave * here * 0.2 + speck * 0.1 + crumb * 0.5, 0.49 + (drift - 0.5) * 0.24 + (wave - 0.5) * here * 0.06 + (speck - 0.5) * 0.15 - crumb * 0.13];
  },
  stone: (u, v) => {
    const wob = (fbm(u * 12, v * 12, 3, 33, 12) - 0.5) * 0.9;
    const [near, next, id] = cells(u * 11 + wob, v * 11 + wob, 31, 11);
    const crack = Math.min(1, (next - near) * 4.5);
    const [n2, x2, id2] = cells(u * 34 + wob, v * 34 + wob, 37, 34);
    const chips = Math.min(1, (x2 - n2) * 3.5);
    const rough = fbm(u * 32, v * 32, 3, 35, 32);
    return [crack * (0.4 + id * 0.35) + chips * 0.12 + rough * 0.16, 0.27 + crack * 0.15 + (id - 0.5) * 0.18 + chips * 0.06 + (id2 - 0.5) * 0.08 + (rough - 0.5) * 0.36 + 0.06];
  },
  paved: (u, v) => {
    const [sx, sy] = [u * 8, v * 8];
    const rough = fbm(u * 40, v * 40, 3, 43, 40);
    const wear = (rough - 0.5) * 0.03;
    const seam = Math.min(Math.min(sx % 1, 1 - (sx % 1)), Math.min(sy % 1, 1 - (sy % 1))) + wear;
    const slab = noise(Math.floor(sx), Math.floor(sy), 41, 8);
    const [near, next, id] = cells(u * 5 + rough * 0.25, v * 5 + rough * 0.25, 45, 5);
    const crack = next - near < 0.014 && id > 0.35 ? 0 : 1;
    // Oil and damp, and grit in the seams.
    const stain = Math.min(0.13, Math.max(0, fbm(u * 7, v * 7, 3, 47, 7) - 0.56) * 0.9);
    const flat = seam < 0.02 ? 0.2 : 1;
    const lip = seam >= 0.02 && seam < 0.045 ? 0.07 : 0;
    const speck = noise(u * 256, v * 256, 49, 256);
    return [flat * (0.7 + crack * 0.2) + rough * 0.1, (flat < 1 ? 0.27 : 0.5 + (slab - 0.5) * 0.13 + lip) + (rough - 0.5) * 0.2 + (speck - 0.5) * 0.09 - (1 - crack) * 0.13 - stain];
  },
  water: (u, v) => {
    const a = fbm(u * 5, v * 7, 3, 51, 0) * 0.5 + fbm(u * 9 + 3, v * 6, 3, 53, 0) * 0.5;
    return [a, 0.5];
  },
};
/** How strongly each surface's bumps show. */
const BUMPS: Record<Layer, number> = { turf: 1.5, grain: 1.7, stone: 4, paved: 1.6, water: 3 };

/** Makes a picture repeat without a seam: its far edges are faded into the near ones. */
function wrapped(make: (u: number, v: number) => [number, number], u: number, v: number): [number, number] {
  const EDGE = 0.12;
  const a = make(u, v);
  const fu = Math.max(0, (u - 1 + EDGE) / EDGE);
  const fv = Math.max(0, (v - 1 + EDGE) / EDGE);
  if (!fu && !fv) return a;
  const out: [number, number] = [0, 0];
  for (const [du, dv, w] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]] as const) {
    if (!w) continue;
    const s = du || dv ? make(u - du, v - dv) : a;
    out[0] += s[0] * w;
    out[1] += s[1] * w;
  }
  return out;
}

/** Lays blades of grass over the turf, each a short stroke that is thin and bright at its tip, leaning with its neighbours. */
function sow(h: Float32Array, l: Float32Array): void {
  let seed = 7;
  const dice = (): number => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const BLADES = 15000;
  for (let n = 0; n < BLADES; n++) {
    const [x, y] = [dice() * SIZE, dice() * SIZE];
    const clump = fbm((x / SIZE) * 9, (y / SIZE) * 9, 2, 11, 9);
    if (dice() > 0.35 + clump) continue;
    const way = noise((x / SIZE) * 11, (y / SIZE) * 11, 15, 11) * 12.6 + (dice() - 0.5) * 2.6;
    const long = 7 + dice() * 12;
    const [cx, cy, bend] = [Math.cos(way), Math.sin(way), (dice() - 0.5) * 0.09];
    const tone = 0.42 + dice() * 0.2 + (clump - 0.5) * 0.25;
    const up = 0.35 + (n / BLADES) * 0.4;
    for (let t = 0; t < long; t += 0.7) {
      const q = t / long;
      const half = q < 0.7 ? 1 : 0;
      const [px, py] = [x + cx * t - cy * bend * t * t, y + cy * t + cx * bend * t * t];
      for (let w = 0; w <= half; w++) {
        const k = ((Math.floor(py + cx * w) + SIZE) % SIZE) * SIZE + ((Math.floor(px - cy * w) + SIZE) % SIZE);
        h[k] = up + q * 0.25;
        l[k] = tone + q * 0.16 - w * 0.06;
      }
    }
  }
}

let made: THREE.DataArrayTexture | null = null;

/** All close-ups in one texture: bumps in red and green, brightness in blue, height in alpha. */
function closeUps(): THREE.DataArrayTexture {
  if (made) return made;
  const data = new Uint8Array(SIZE * SIZE * 4 * LAYERS.length);
  const h = new Float32Array(SIZE * SIZE);
  const l = new Float32Array(SIZE * SIZE);
  LAYERS.forEach((name, layer) => {
    const make = SURFACE[name];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) [h[y * SIZE + x], l[y * SIZE + x]] = wrapped(make, x / SIZE, y / SIZE);
    if (name === 'turf') sow(h, l);
    const bump = BUMPS[name];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const at = (dx: number, dy: number): number => h[((y + dy + SIZE) % SIZE) * SIZE + ((x + dx + SIZE) % SIZE)]!;
        const o = (layer * SIZE * SIZE + y * SIZE + x) * 4;
        data[o] = clamp(128 + (at(-1, 0) - at(1, 0)) * bump * 128);
        data[o + 1] = clamp(128 + (at(0, -1) - at(0, 1)) * bump * 128);
        data[o + 2] = clamp(l[y * SIZE + x]! * 255);
        data[o + 3] = clamp(h[y * SIZE + x]! * 255);
      }
    }
  });
  made = new THREE.DataArrayTexture(data, SIZE, SIZE, LAYERS.length);
  made.format = THREE.RGBAFormat;
  made.type = THREE.UnsignedByteType;
  made.colorSpace = THREE.NoColorSpace;
  made.wrapS = THREE.RepeatWrapping;
  made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.anisotropy = 4;
  made.generateMipmaps = true;
  made.needsUpdate = true;
  return made;
}

function clamp(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/** Leaves out the close-ups (`plain`), for slower devices. */
export function setPlain(m: THREE.Material, plain: boolean): void {
  m.defines = plain ? { PLAIN: '' } : {};
  m.needsUpdate = true;
}

/** The ground: `colours` over the whole map, and `parts` with the share of each of the four surfaces. */
export function groundMaterial(colours: THREE.Texture, parts: THREE.Texture, width: number, height: number): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ map: colours });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uClose = { value: closeUps() };
    shader.uniforms.uParts = { value: parts };
    shader.uniforms.uSize = { value: new THREE.Vector2(width, height) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying vec3 vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;\nvUp = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mediump sampler2DArray uClose;
uniform sampler2D uParts;
uniform vec2 uSize;
varying vec3 vAt;
varying vec3 vUp;
vec3 bump = vec3(0.0);`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 paint = texture2D(map, vMapUv).rgb;
#ifndef PLAIN
vec4 share = texture2D(uParts, vMapUv);
// Steep faces are seen from the side, so the picture is laid on from there.
vec3 up = normalize(vUp);
float steep = 1.0 - smoothstep(0.72, 0.9, up.y);
bool side = up.y < 0.8;
bool alongX = abs(up.x) < abs(up.z);
vec2 uv = (side ? (alongX ? vAt.xy : vAt.zy) * vec2(1.0, 1.25) : vAt.xz) / ${COVERS.toFixed(1)};
share = mix(share, vec4(0.0, 0.0, 1.0, 0.0), steep);
// Only the two surfaces there is most of are looked up: hardly any spot has more.
vec2 most = share.x >= share.y ? vec2(0.0, share.x) : vec2(1.0, share.y);
vec2 next = share.x >= share.y ? vec2(1.0, share.y) : vec2(0.0, share.x);
if (share.z > most.y) { next = most; most = vec2(2.0, share.z); } else if (share.z > next.y) next = vec2(2.0, share.z);
if (share.w > most.y) { next = most; most = vec2(3.0, share.w); } else if (share.w > next.y) next = vec2(3.0, share.w);
vec4 a = texture(uClose, vec3(uv, most.x));
vec4 b = texture(uClose, vec3(uv, next.x));
// Where two surfaces meet, the higher parts of each stand out.
vec2 w = vec2(most.y, next.y) * (0.12 + vec2(a.a, b.a));
w *= w;
vec4 close = (a * w.x + b * w.y) / max(1e-4, w.x + w.y);
paint *= close.b * 2.0;
// Large, faint patches keep the close-up from showing that it repeats.
float far = texture(uClose, vec3(vAt.xz / 61.0 + 0.37, 4.0)).a + texture(uClose, vec3(vAt.zx / 23.0, 4.0)).a - 1.0;
paint *= 1.0 + far * 0.34;
// Layers of rock in cliffs.
paint *= 1.0 - steep * 0.2 * (0.5 + 0.5 * sin(vAt.y * 8.0 + (vAt.x + vAt.z) * 0.7 + close.a * 3.0));
vec2 tilt = close.rg * 2.0 - 1.0;
bump = side ? (alongX ? vec3(tilt.x, tilt.y, 0.0) : vec3(0.0, tilt.y, tilt.x)) : vec3(tilt.x, 0.0, tilt.y);
#endif
// Past the edge of the map it gets dark.
vec2 past = max(-vAt.xz, vAt.xz - uSize);
paint *= 1.0 - 0.72 * smoothstep(0.0, 9.0, max(past.x, past.y));
diffuseColor.rgb = paint;`,
      )
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(bump * 0.9, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

/** Water with small waves that run two ways, see-through by the shore (`deep`, 0..1, at each corner), with foam along it. */
export function waterMaterial(colour: THREE.ColorRepresentation): THREE.MeshPhongMaterial {
  const m = new THREE.MeshPhongMaterial({ color: colour, specular: 0x4a463c, shininess: 210, transparent: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uClose = { value: closeUps() };
    shader.uniforms.uTime = kitTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float deep;\nvarying float vDeep;\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;\nvDeep = deep;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray uClose;\nuniform float uTime;\nvarying float vDeep;\nvarying vec3 vAt;\nvec2 waves = vec2(0.0);')
      .replace(
        '#include <map_fragment>',
        `vec4 one = texture(uClose, vec3(vAt.xz / 7.0 + vec2(uTime * 0.012, uTime * 0.02), 4.0));
vec4 two = texture(uClose, vec3(vAt.zx / 11.0 + vec2(-uTime * 0.015, uTime * 0.01), 4.0));
waves = (one.rg + two.rg) - 1.0;
float swell = one.a + two.a - 1.0;
diffuseColor.rgb = mix(diffuseColor.rgb * 1.55 + vec3(0.02, 0.05, 0.04), diffuseColor.rgb * 0.8, smoothstep(0.1, 0.9, vDeep));
diffuseColor.rgb *= 1.0 + swell * 0.5;
diffuseColor.a = mix(0.42, 0.93, smoothstep(0.0, 0.55, vDeep));
// Foam laps at the shore.
float edge = vDeep + swell * 0.22 + sin(uTime * 0.9 + vAt.x * 0.35 + vAt.z * 0.27) * 0.035;
float foam = smoothstep(0.17, 0.1, abs(edge - 0.14) + 0.06) * smoothstep(0.35, 0.65, one.a * 0.6 + two.a * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.88), foam * 0.8);
diffuseColor.a = max(diffuseColor.a, foam * 0.75);`,
      )
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(waves.x, 0.0, waves.y, 0.0)).xyz * 0.42);');
  };
  m.customProgramCacheKey = () => 'water';
  return m;
}
