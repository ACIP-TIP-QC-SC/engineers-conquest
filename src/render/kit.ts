import * as THREE from 'three';
import { shadeCorners } from './occlusion';
import { SKIN, bumps, skins, type Skin } from './skins';

/**
 * A kit for building models in code. A model is put together from blocks, wheels, tracks,
 * barrels and so on; the kit melts them into one shape with one material, so that all
 * units of a kind are one draw call. Models face +x, stand on y = 0, and are measured in tiles.
 *
 * Moving parts move in the graphics chip: each corner knows what it hangs on (`rig`),
 * and each unit says how far it has driven, whether it moves, and how far its gun has kicked back.
 */

/**
 * How a part moves: not at all, turning wheel, running track, stepping leg, rotor about the upright, drill about +x,
 * kicking back with the gun, as part of a soldier who walks (thigh, shin, everything above the hips, and a swinging arm),
 * or nodding up and down by itself.
 */
const RIG_NONE = 0;
const RIG_WHEEL = 1;
const RIG_TRACK = 2;
const RIG_LEG = 3;
const RIG_ROTOR = 4;
const RIG_DRILL = 5;
const RIG_RECOIL = 6;
const RIG_THIGH = 7;
const RIG_SHIN = 8;
const RIG_BODY = 9;
const RIG_ARM = 10;
const RIG_NOD = 11;
/** Where a soldier's knee is, as a share of the height of the hip, and the hip as a share of the shoulder's. */
export const KNEE = 0.53;
const HIP = 0.6;

type Rig = readonly [kind: number, a: number, b: number, c: number];

/** What a part is painted: the unit's own colour, its owner's, or a colour of its own. */
export type Paint = 'body' | 'trim' | number;

export interface Look {
  /** 'body' when left out. */
  paint?: Paint;
  skin?: Skin;
  /** Brighter or darker than its colour. */
  shade?: number;
  /** It gives light. */
  glow?: boolean;
  /** Left out of the simple version, drawn from far away. */
  fine?: boolean;
  /** Left out of the middle version too: only to be seen from close by. */
  tiny?: boolean;
  /** Lit as if it lay flat: for blades of grass, too thin to have sides. */
  flat?: boolean;
  /** Turned about x, y and z (radians) round its own middle. */
  turn?: readonly [number, number, number];
  /** Pictures per tile, or 'fit' for one over the whole face. */
  scale?: number | 'fit';
  rig?: Rig;
}

export const STEEL = 0x8b9096;
export const DARK = 0x3a3d42;
export const BLACK = 0x1c1d20;
export const RUBBER = 0x2a2a2c;
export const GLASS = 0x35506a;
export const HAZARD = 0xe8b32a;
export const RUST = 0x8a5638;
export const SKINTONE = 0xc99a72;
export const CONCRETE = 0xa8a59c;
export const BRASS = 0xc9a24a;
export const COPPER = 0xb8703c;
export const LIGHT = 0xffe9b0;

const tmpColour = new THREE.Color();

/** The corners of a block's faces, by number: bottom four, then top four, going round. */
const FACES = [[4, 7, 6, 5], [1, 5, 6, 2], [0, 3, 7, 4], [3, 2, 6, 7], [0, 4, 5, 1], [0, 1, 2, 3]] as const;
/** Its edges: two corners and the two faces that meet there. */
const EDGES: [number, number, number, number][] = [];
for (let f = 0; f < 6; f++) {
  for (let g = f + 1; g < 6; g++) {
    const both = FACES[f]!.filter((c) => (FACES[g] as readonly number[]).includes(c));
    if (both.length === 2) EDGES.push([both[0]!, both[1]!, f, g]);
  }
}

export class Kit {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly skin: number[] = [];
  private readonly paint: number[] = [];
  private readonly rig: number[] = [];
  /** Everything added is moved and mirrored by this. */
  private frame = new THREE.Matrix4();
  /** The simple version, for far away: parts marked fine are left out, and round ones have fewer sides. */
  readonly simple: boolean;
  /** The full version, for close by: with tiny parts and rounded edges. */
  readonly full: boolean;
  /** The barest version, for shadows and for crowds seen from far away, where a soldier is a few dots tall. */
  readonly bare: boolean;

  /**
   * `level` is 0 for the full version, 1 for the middle, 2 (or true) for the simple one and 3 for the barest.
   * With `cell`, blocks longer than that many tiles are cut up, so that shade can fall on part of them.
   */
  constructor(level: number | boolean = 0, private readonly cell = 0) {
    this.bare = level === 3;
    this.simple = level === true || level === 2 || this.bare;
    this.full = level === false || level === 0;
  }

  skips(look: Look): boolean {
    return (this.simple && (look.fine || look.tiny)) || (!this.full && look.tiny) || false;
  }

  /** Sides of a round part at this level. */
  private sides(n: number): number {
    return this.bare ? Math.max(4, Math.round(n * 0.3)) : this.simple ? Math.max(5, n >> 1) : this.full ? Math.round(n * 1.4) : n;
  }

  /** Adds what `make` builds, moved to (x, y, z) and turned about the upright. */
  at(x: number, y: number, z: number, make: () => void, turn = 0, scale = 1): this {
    const old = this.frame;
    this.frame = old.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)).scale(new THREE.Vector3(scale, scale, scale));
    make();
    this.frame = old;
    return this;
  }

  /** Twice: once on each side (z and -z). `side` is 1 and -1. */
  both(make: (side: 1 | -1) => void): this {
    make(1);
    make(-1);
    return this;
  }

  /** A block `w` long (x), `h` tall (y) and `d` wide (z), its middle at (x, y, z). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, look: Look = {}): this {
    return this.block(w, h, d, w, d, 0, x, y, z, look);
  }

  /** A block whose top is `tw` by `td` and shifted by `shift` along x: slopes, wedges, turrets. */
  block(w: number, h: number, d: number, tw: number, td: number, shift: number, x: number, y: number, z: number, look: Look = {}): this {
    const [a, b, c] = [w / 2, h / 2, d / 2];
    const [ta, tc] = [tw / 2, td / 2];
    // Corners: bottom four, then top four, going round.
    const p = [[-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c], [-ta + shift, b, -tc], [ta + shift, b, -tc], [ta + shift, b, tc], [-ta + shift, b, tc]] as const;
    if (this.skips(look)) return this;
    const least = Math.min(w, h, d, Math.max(tw, 0.001), Math.max(td, 0.001));
    if (this.full && least > 0.035 && !look.glow) return this.rounded(p, Math.min(0.022, least * 0.14), x, y, z, look);
    const out: number[] = [];
    for (const f of FACES) this.quad(out, f.map((n) => p[n]!));
    return this.flat(out, x, y, z, look);
  }

  /** A face with four corners, cut up when it is large. */
  private quad(out: number[], [a, b, c, d]: readonly (readonly number[])[]): void {
    const far = (p: readonly number[], q: readonly number[]): number => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
    const cuts = (long: number): number => (this.cell && !this.simple ? Math.max(1, Math.min(9, Math.round(long / this.cell))) : 1);
    const [nu, nv] = [cuts(Math.max(far(a!, b!), far(d!, c!))), cuts(Math.max(far(b!, c!), far(a!, d!)))];
    const at = (u: number, v: number): number[] => [0, 1, 2].map((k) => (a![k]! * (1 - u) + b![k]! * u) * (1 - v) + (d![k]! * (1 - u) + c![k]! * u) * v);
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const [q, r, s, t] = [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)];
        out.push(...q, ...r, ...s, ...q, ...s, ...t);
      }
    }
  }

  /** A block with its edges taken off by `cut`, so that they catch the light. */
  private rounded(p: readonly (readonly number[])[], cut: number, x: number, y: number, z: number, look: Look): this {
    const pos: number[] = [];
    const nor: number[] = [];
    const V = (n: number): THREE.Vector3 => new THREE.Vector3(...(p[n] as [number, number, number]));
    // Each face, drawn in from its edges.
    const inner = FACES.map((f) => {
      const c = f.map(V);
      const n = c[1]!.clone().sub(c[0]!).cross(c[2]!.clone().sub(c[0]!));
      if (n.lengthSq() < 1e-12) n.copy(c[2]!).sub(c[0]!).cross(c[3]!.clone().sub(c[0]!));
      n.normalize();
      const at = new Map<number, THREE.Vector3>();
      f.forEach((id, k) => {
        const spot = c[k]!.clone();
        for (const other of [c[(k + 1) % 4]!, c[(k + 3) % 4]!]) {
          const way = other.clone().sub(c[k]!);
          const long = way.length();
          if (long > 1e-6) spot.addScaledVector(way, Math.min(cut / long, 0.3));
        }
        at.set(id, spot);
      });
      return { n, at };
    });
    FACES.forEach((f, k) => {
      const { n, at } = inner[k]!;
      const first = pos.length;
      this.quad(pos, f.map((id) => at.get(id)!.toArray()));
      for (let q = first; q < pos.length; q += 3) nor.push(n.x, n.y, n.z);
    });
    const side = new THREE.Vector3();
    const face = (v: THREE.Vector3[], n: THREE.Vector3[]): void => {
      side.crossVectors(v[1]!.clone().sub(v[0]!), v[2]!.clone().sub(v[0]!));
      const order = side.dot(n[0]!.clone().add(n[1]!).add(n[2]!)) < 0 ? [0, 2, 1] : [0, 1, 2];
      for (const o of order) {
        pos.push(...v[o]!.toArray());
        nor.push(...n[o]!.toArray());
      }
    };
    for (const [a, b, f, g] of EDGES) {
      const [F, G] = [inner[f]!, inner[g]!];
      face([F.at.get(a)!, F.at.get(b)!, G.at.get(b)!], [F.n, F.n, G.n]);
      face([F.at.get(a)!, G.at.get(b)!, G.at.get(a)!], [F.n, G.n, G.n]);
    }
    for (let c = 0; c < 8; c++) {
      const of = inner.filter((f) => f.at.has(c));
      face(of.map((f) => f.at.get(c)!), of.map((f) => f.n));
    }
    this.lay(pos, nor, x, y, z, look);
    return this;
  }

  /**
   * A soft shape through rings one above the other, as a body: each ring is [y, half its depth (x), half its width (z), how far
   * forward its middle is]. Closed at both ends.
   */
  loft(rings: readonly (readonly [y: number, deep: number, wide: number, on?: number])[], x: number, y: number, z: number, look: Look = {}, sides = 12): this {
    if (this.skips(look)) return this;
    const n = this.bare ? 4 : this.simple ? 6 : this.full ? sides : Math.max(6, Math.round(sides * 0.66));
    const list = this.simple && rings.length > 4 ? rings.filter((_, k) => k % 2 === 0 || k === rings.length - 1) : rings;
    const [low, high] = [list[0]!, list.at(-1)!];
    const all = [[low[0], 0.001, 0.001, low[3]] as const, ...list, [high[0], 0.001, 0.001, high[3]] as const];
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    const index: number[] = [];
    all.forEach(([h, deep, wide, on = 0]) => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        pos.push(on + Math.cos(a) * deep, h, Math.sin(a) * wide);
      }
    });
    for (let r = 0; r + 1 < all.length; r++) {
      for (let k = 0; k < n; k++) {
        const [a, b] = [r * n + k, r * n + ((k + 1) % n)];
        if (r > 0) index.push(a, a + n, b);
        if (r + 2 < all.length) index.push(b, a + n, b + n);
        else if (r === 0) index.push(b, a + n, b + n);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return this.add(g, x, y, z, look);
  }

  /** An arm or leg from one spot to another, round at both ends, `ra` thick at the first and `rb` at the second (radii). */
  limb(a: readonly [number, number, number], b: readonly [number, number, number], ra: number, rb: number, look: Look = {}, sides = 8): this {
    if (this.skips(look)) return this;
    const from = new THREE.Vector3(...a);
    const way = new THREE.Vector3(...b).sub(from);
    const long = way.length();
    if (this.bare) return this.rod(a, b, (ra + rb) * 0.55, look);
    const cap = this.full ? [0.45, 0.88] : [];
    const blunt = this.full ? 1 : 0.7;
    const line = [new THREE.Vector2(0.0005, -ra * blunt)];
    for (const q of cap) line.push(new THREE.Vector2(ra * q, -ra * Math.sqrt(1 - q * q)));
    line.push(new THREE.Vector2(ra, 0), new THREE.Vector2(rb, long));
    for (const q of [...cap].reverse()) line.push(new THREE.Vector2(rb * q, long + rb * Math.sqrt(1 - q * q)));
    line.push(new THREE.Vector2(0.0005, long + rb * blunt));
    const g = new THREE.LatheGeometry(line, this.simple ? 4 : this.full ? sides : Math.min(sides, 6));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()));
    return this.add(g, from.x, from.y, from.z, look);
  }

  /** A round part: radius `r0` at the bottom, `r1` at the top, standing up unless turned. */
  tube(r0: number, r1: number, h: number, x: number, y: number, z: number, look: Look = {}, sides = 10, open = false): this {
    const g = new THREE.CylinderGeometry(r1, r0, h, this.sides(sides), 1, open);
    return this.add(g, x, y, z, look);
  }

  /** A round part lying along x. */
  pipe(r0: number, r1: number, long: number, x: number, y: number, z: number, look: Look = {}, sides = 10): this {
    const g = new THREE.CylinderGeometry(r1, r0, long, this.sides(sides)).rotateZ(-Math.PI / 2);
    return this.add(g, x, y, z, look);
  }

  ball(r: number, x: number, y: number, z: number, look: Look = {}, squash = 1, sides = 10): this {
    const n = this.sides(sides);
    return this.add(new THREE.SphereGeometry(r, n, Math.max(3, n >> 1)).scale(1, squash, 1), x, y, z, look);
  }

  /** An uneven lump with flat faces: rocks, treetops, bushes. `seed` picks its shape. */
  lump(r: number, x: number, y: number, z: number, look: Look = {}, squash = 1, seed = 0): this {
    if (this.skips(look)) return this;
    const g = new THREE.IcosahedronGeometry(r, this.simple ? 0 : this.full && r > 0.25 ? 2 : 1);
    const p = g.getAttribute('position').array as Float32Array;
    for (let k = 0; k < p.length; k += 3) {
      // The same corner of neighbouring faces moves the same way.
      const at = Math.round((p[k]! / r) * 50) * 73 + Math.round((p[k + 1]! / r) * 50) * 179 + Math.round((p[k + 2]! / r) * 50) * 283 + seed * 997;
      const n = 1 + (Math.abs(Math.sin(at * 12.9898) * 43758.5453) % 1) * 0.42 - 0.24;
      p[k]! *= n;
      p[k + 1]! *= n * squash;
      p[k + 2]! *= n;
    }
    return this.flat([...p], x, y, z, look);
  }

  /** Half a ball, flat side down. */
  dome(r: number, x: number, y: number, z: number, look: Look = {}, squash = 1, sides = 12): this {
    const n = Math.max(this.bare ? 5 : 6, this.sides(sides));
    return this.add(new THREE.SphereGeometry(r, n, Math.max(2, n >> 2), 0, Math.PI * 2, 0, Math.PI / 2).scale(1, squash, 1), x, y, z, look);
  }

  ring(r: number, thick: number, x: number, y: number, z: number, look: Look = {}, sides = 14): this {
    const n = Math.max(6, this.sides(sides));
    return this.add(new THREE.TorusGeometry(r, thick, this.simple ? 3 : this.full ? 6 : 5, this.bare ? 6 : n).rotateX(Math.PI / 2), x, y, z, look);
  }

  /** A straight rod from one spot to another. */
  rod(a: readonly [number, number, number], b: readonly [number, number, number], thick: number, look: Look = {}, sides = thick > 0.03 ? 8 : 5): this {
    const from = new THREE.Vector3(...a);
    const way = new THREE.Vector3(...b).sub(from);
    const g = new THREE.CylinderGeometry(thick, thick, way.length(), this.simple ? 3 : this.full ? sides : Math.min(5, sides), 1, this.bare);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()));
    const mid = from.addScaledVector(way, 0.5);
    return this.add(g, mid.x, mid.y, mid.z, look);
  }

  /** A wheel of radius `r`, `wide` across, that rolls. */
  wheel(r: number, wide: number, x: number, z: number, y = r, look: Look = {}): this {
    const rig: Rig = [RIG_WHEEL, x, y, r];
    const n = this.bare ? 5 : this.simple ? 7 : this.full ? 18 : 12;
    const tyre = new THREE.CylinderGeometry(r, r, wide, n, 1, true).rotateX(Math.PI / 2);
    this.add(tyre, x, y, z, { paint: RUBBER, skin: 'track', scale: 1.6, ...look, rig });
    // The tyre bulges a little round the hub.
    const face = (out: number): THREE.BufferGeometry => new THREE.CircleGeometry(r, n).translate(0, 0, out);
    if (this.full) this.add(new THREE.TorusGeometry(r * 0.86, r * 0.14, 4, n), x, y, z + (z < 0 ? -wide : wide) / 2, { paint: RUBBER, skin: 'plain', rig });
    this.add(face(0), x, y, z + wide / 2, { paint: STEEL, skin: 'hub', scale: 'fit', rig });
    if (!this.simple) this.add(new THREE.CircleGeometry(r, n).rotateY(Math.PI), x, y, z - wide / 2, { paint: STEEL, skin: 'hub', scale: 'fit', rig });
    return this;
  }

  /** Tracks on both sides: a running belt round wheels, `long` over all, `tall` high, `wide` across, their middles `z` from the middle line. */
  tracks(long: number, tall: number, wide: number, z: number, x = 0, wheels = 5): this {
    const r = tall / 2;
    const straight = long / 2 - r;
    const round = this.bare ? 2 : this.simple ? 3 : 6;
    // Round the outside, starting at the bottom rear, forward, up and back.
    const rim: [number, number][] = [];
    for (let k = 0; k <= round; k++) rim.push([straight + Math.sin((k / round) * Math.PI) * r, r - Math.cos((k / round) * Math.PI) * r]);
    for (let k = 0; k <= round; k++) rim.push([-straight - Math.sin((k / round) * Math.PI) * r, r + Math.cos((k / round) * Math.PI) * r]);
    return this.both((side) => {
      const cz = z * side;
      let along = 0;
      rim.forEach(([ax, ay], k) => {
        const [bx, by] = rim[(k + 1) % rim.length]!;
        const len = Math.hypot(bx - ax, by - ay);
        const n = [(by - ay) / len, -(bx - ax) / len, 0];
        const corner = (px: number, py: number, pz: number, u: number, v: number): void => {
          this.push(px + x, py, pz, n[0]!, n[1]!, 0, u, v, 'track', { paint: DARK, shade: 1.25, rig: [RIG_TRACK, 0, 0, 1.5] });
        };
        const [z0, z1] = [cz - wide / 2, cz + wide / 2];
        const [u0, u1] = [along * 1.5, (along + len) * 1.5];
        corner(ax, ay, z0, u0, 0);
        corner(bx, by, z1, u1, 1);
        corner(ax, ay, z1, u0, 1);
        corner(ax, ay, z0, u0, 0);
        corner(bx, by, z0, u1, 0);
        corner(bx, by, z1, u1, 1);
        along += len;
      });
      // The side of the running gear, with its wheels.
      const plate: number[] = [];
      const outer = cz + (side * wide) / 2;
      for (let k = 1; k + 1 < rim.length; k++) {
        const [a, b, c] = [rim[0]!, rim[k]!, rim[k + 1]!];
        const tri = [a, b, c].map(([px, py]) => [px, py, 0]);
        if (side < 0) tri.reverse();
        plate.push(...tri.flat());
      }
      this.flat(plate, x, 0, outer - side * 0.02, { paint: BLACK });
      const each = (straight * 2) / Math.max(1, wheels - 1);
      for (let k = 0; k < wheels; k++) {
        const wx = x - straight + each * k;
        const wr = Math.min(r * 0.78, each * 0.47);
        const face = new THREE.CircleGeometry(wr, this.bare ? 4 : this.simple ? 6 : this.full ? 16 : 12);
        if (side < 0) face.rotateY(Math.PI);
        this.add(face, wx, wr + tall * 0.08, outer + side * 0.015, { paint: STEEL, skin: 'hub', scale: 'fit', rig: [RIG_WHEEL, wx, wr + tall * 0.08, wr] });
      }
    });
  }

  /** Looks for a leg that swings about its hip at (x, y); `phase` 0 or 1 for left and right, `reach` how far it swings (radians). */
  static leg(x: number, y: number, phase: number, reach = 0.5): Rig {
    return [RIG_LEG, x, y, (phase + 0.001) * Math.PI + Math.round(reach * 100) * 10];
  }

  /** For a soldier's thigh, or what hangs on it: it swings about the hip at (x, y). `phase` 0 or 1 for left and right, `reach` in radians. */
  static thigh(x: number, y: number, phase: number, reach = 0.6): Rig {
    return [RIG_THIGH, x, y, Kit.leg(x, y, phase, reach)[3]];
  }

  /** For the shin and foot below that thigh: they also bend at the knee. */
  static shin(x: number, y: number, phase: number, reach = 0.6): Rig {
    return [RIG_SHIN, x, y, Kit.leg(x, y, phase, reach)[3]];
  }

  /** For everything above a soldier's hips at height y: it sinks a little with every long step, and gives way when he fires. */
  static torso(y: number, reach = 0.6): Rig {
    return [RIG_BODY, 0, y, Kit.leg(0, y, 0, reach)[3]];
  }

  /** For an arm that swings from the shoulder at (x, y). */
  static arm(x: number, y: number, phase: number, reach = 0.5): Rig {
    return [RIG_ARM, x, y, Kit.leg(x, y, phase, reach)[3]];
  }

  /** All that `make` builds gets this rig, unless it has one of its own. */
  rigged(rig: Rig, make: () => void): this {
    const old = this.given;
    this.given = rig;
    make();
    this.given = old;
    return this;
  }
  private given: Rig | null = null;

  /** Spins about the upright through (x, z), `turns` a second. */
  static rotor(x: number, z: number, turns: number): Rig {
    return [RIG_ROTOR, x, z, turns];
  }

  /** Spins about the line along x at height y. */
  static drill(y: number, turns: number): Rig {
    return [RIG_DRILL, y, 0, turns];
  }

  /** Nods about the line across at (x, y), as a pump's beam does, `turns` times a second. */
  static nod(x: number, y: number, turns: number): Rig {
    return [RIG_NOD, x, y, turns];
  }

  /** Kicks back when it fires. */
  static readonly recoil: Rig = [RIG_RECOIL, 0, 0, 0];

  /** Any other shape. */
  add(g: THREE.BufferGeometry, x: number, y: number, z: number, look: Look = {}): this {
    if (this.skips(look)) return this;
    const shape = g.index ? g.toNonIndexed() : g;
    const p = shape.getAttribute('position').array;
    const n = shape.getAttribute('normal').array;
    this.lay(p, n, x, y, z, look);
    return this;
  }

  /** Flat faces: three corners each. */
  private flat(p: number[], x: number, y: number, z: number, look: Look): this {
    if (this.skips(look)) return this;
    const n: number[] = [];
    for (let k = 0; k < p.length; k += 9) {
      const [ux, uy, uz] = [p[k + 3]! - p[k]!, p[k + 4]! - p[k + 1]!, p[k + 5]! - p[k + 2]!];
      const [vx, vy, vz] = [p[k + 6]! - p[k]!, p[k + 7]! - p[k + 1]!, p[k + 8]! - p[k + 2]!];
      const c = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(c[0]!, c[1]!, c[2]!) || 1;
      for (let q = 0; q < 3; q++) n.push(c[0]! / l, c[1]! / l, c[2]! / l);
    }
    this.lay(p, n, x, y, z, look);
    return this;
  }

  private lay(p: ArrayLike<number>, n: ArrayLike<number>, x: number, y: number, z: number, look: Look): void {
    const spin = new THREE.Matrix4();
    if (look.turn) spin.makeRotationFromEuler(new THREE.Euler(...look.turn));
    const skin = look.skin ?? 'panel';
    const size = [0, 1, 2].map((a) => {
      let [lo, hi] = [Infinity, -Infinity];
      for (let k = a; k < p.length; k += 3) [lo, hi] = [Math.min(lo, p[k]!), Math.max(hi, p[k]!)];
      return [lo, hi - lo || 1] as const;
    });
    // What is too small to be made out from where this version is seen isn't built.
    if (!this.full && Math.max(...size.map(([, long]) => long)) < (this.bare ? 0.13 : this.simple ? 0.085 : 0.04)) return;
    const v = new THREE.Vector3();
    const m = new THREE.Vector3();
    for (let t = 0; t < p.length; t += 9) {
      // The picture is laid on from the side each face looks to most.
      const face = [0, 1, 2].map((a) => Math.abs(n[t + a]! + n[t + 3 + a]! + n[t + 6 + a]!));
      const main = face[1]! >= face[0]! && face[1]! >= face[2]! ? 1 : face[0]! >= face[2]! ? 0 : 2;
      const [ua, va] = main === 1 ? [0, 2] : main === 0 ? [2, 1] : [0, 1];
      for (let k = t; k < t + 9; k += 3) {
        v.set(p[k]!, p[k + 1]!, p[k + 2]!).applyMatrix4(spin);
        if (look.flat) m.set(0, 1, 0);
        else m.set(n[k]!, n[k + 1]!, n[k + 2]!).transformDirection(spin);
        const fit = look.scale === 'fit';
        const uv = [ua, va].map((a) => (fit ? (p[k + a]! - size[a]![0]) / size[a]![1] : (p[k + a]! - size[a]![0]) * ((look.scale as number | undefined) ?? 1)));
        this.push(v.x + x, v.y + y, v.z + z, m.x, m.y, m.z, uv[0]!, uv[1]!, skin, look);
      }
    }
  }

  private push(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, skin: Skin, look: Look): void {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(this.frame);
    const n = new THREE.Vector3(nx, ny, nz).transformDirection(this.frame);
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.skin.push(u, v, SKIN[skin]);
    const { paint = 'body', shade = 1, glow = false } = look;
    const code = (paint === 'body' ? 1 : paint === 'trim' ? 2 : 0) + (glow ? 4 : 0);
    if (typeof paint === 'number') tmpColour.set(paint).multiplyScalar(shade);
    else tmpColour.setRGB(shade, shade, shade);
    this.paint.push(tmpColour.r, tmpColour.g, tmpColour.b, code);
    let [kind, a, b, c] = look.rig ?? this.given ?? [RIG_NONE, 0, 0, 0];
    if (kind !== RIG_NONE && kind !== RIG_TRACK && kind !== RIG_RECOIL) {
      // What it turns about moves along with the frame.
      const pivot = new THREE.Vector3(kind === RIG_DRILL ? 0 : a, kind === RIG_ROTOR ? 0 : kind === RIG_DRILL ? a : b, kind === RIG_ROTOR ? b : 0).applyMatrix4(this.frame);
      if (kind === RIG_ROTOR) [a, b] = [pivot.x, pivot.z];
      else if (kind === RIG_DRILL) a = pivot.y;
      else [a, b] = [pivot.x, pivot.y];
      if (kind === RIG_WHEEL) c *= this.frame.getMaxScaleOnAxis();
    }
    this.rig.push(kind, a, b, c);
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  geometry(): THREE.BufferGeometry {
    shadeCorners(this.pos, this.nor, this.paint, (corner) => {
      const kind = this.rig[corner * 4]!;
      return kind === RIG_WHEEL || kind === RIG_ROTOR || kind === RIG_DRILL || kind === RIG_NOD;
    });
    return shared([['position', this.pos, 3], ['normal', this.nor, 3], ['skin', this.skin, 3], ['paint', this.paint, 4], ['rig', this.rig, 4]]);
  }
}

/** Corners count as one when all their numbers agree to 1 / SAME. */
const SAME = 4096;

/**
 * One shape from the corners of its triangles, in which triangles that meet share their corners. The graphics
 * chip then works out each corner once instead of once for every triangle: less than half the work.
 */
function shared(parts: readonly (readonly [name: string, values: readonly number[], size: number])[]): THREE.BufferGeometry {
  const corners = parts[0]![1].length / parts[0]![2];
  const width = parts.reduce((n, [, , size]) => n + size, 0);
  const index = new Uint32Array(corners);
  /** The corners kept, by number in the list that came in, and their rounded numbers. */
  const kept: number[] = [];
  const round = new Int32Array(corners * width);
  // A table of the corners kept, by a number made from what they hold.
  const room = 2 ** Math.ceil(Math.log2(corners * 2 + 2));
  const table = new Int32Array(room).fill(-1);
  const here = new Int32Array(width);
  for (let k = 0; k < corners; k++) {
    let q = 0;
    let hash = 0;
    for (const [, values, size] of parts) {
      for (let c = 0; c < size; c++) {
        const v = Math.round(values[k * size + c]! * SAME);
        here[q++] = v;
        hash = Math.imul(hash ^ v, 0x9e3779b1);
        hash ^= hash >>> 15;
      }
    }
    let at = (hash >>> 0) & (room - 1);
    for (; table[at]! >= 0; at = (at + 1) & (room - 1)) {
      const o = table[at]! * width;
      let same = true;
      for (let c = 0; same && c < width; c++) same = round[o + c] === here[c];
      if (same) break;
    }
    if (table[at]! < 0) {
      table[at] = kept.length;
      round.set(here, kept.length * width);
      kept.push(k);
    }
    index[k] = table[at]!;
  }
  const g = new THREE.BufferGeometry();
  for (const [name, values, size] of parts) {
    const out = new Float32Array(kept.length * size);
    kept.forEach((k, n) => {
      for (let c = 0; c < size; c++) out[n * size + c] = values[k * size + c]!;
    });
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** Where each level of detail lies in the index of a shape that holds several: its first corner and how many. */
type Range = readonly [first: number, count: number];

/** Several levels of detail of one thing in one shape, so that any of them can be drawn from the same buffers. */
export interface Levels {
  readonly shape: THREE.BufferGeometry;
  readonly ranges: readonly Range[];
}

export function stacked(levels: readonly THREE.BufferGeometry[]): Levels {
  const shape = new THREE.BufferGeometry();
  const counts = levels.map((g) => g.getAttribute('position').count);
  const corners = counts.reduce((a, b) => a + b, 0);
  for (const [name, a] of Object.entries(levels[0]!.attributes)) {
    const out = new Float32Array(corners * a.itemSize);
    let o = 0;
    for (const g of levels) {
      const from = g.getAttribute(name).array;
      out.set(from, o);
      o += from.length;
    }
    shape.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  const total = levels.reduce((n, g) => n + g.index!.count, 0);
  const index = corners < 65536 ? new Uint16Array(total) : new Uint32Array(total);
  const ranges: Range[] = [];
  let [at, base] = [0, 0];
  levels.forEach((g, k) => {
    const from = g.index!.array;
    for (let q = 0; q < from.length; q++) index[at + q] = from[q]! + base;
    ranges.push([at, from.length]);
    at += from.length;
    base += counts[k]!;
  });
  shape.setIndex(new THREE.BufferAttribute(index, 1));
  return { shape, ranges };
}

const VERTEX_HEAD = /* glsl */ `
attribute vec3 skin;
attribute vec4 paint;
attribute vec4 rig;
attribute vec3 iTrim;
attribute vec3 iMove;
uniform float uTime;
varying vec3 vSkin;
varying vec3 vTint;
varying float vGlow;
varying float vLow;
`;

/**
 * Moves a corner as its rig says; iMove is how far the unit has driven, how much it is on the move (0..1),
 * and its gun's kick. For buildings the second is RUNNING, OUT (lights off, nothing turns), or below 0 for one
 * going up: nothing stands higher than that yet.
 */
const CUT = /* glsl */ `
if (iMove.y < 0.0) transformed.y = min(transformed.y, -iMove.y);
`;
const VERTEX_RIG = /* glsl */ `
#include <begin_vertex>
float running = 1.0 - step(1.5, iMove.y);
vSkin = skin;
float kind = rig.x;
if (kind > 0.5) {
  if (kind < 1.5) {
    float a = -iMove.x / rig.w;
    vec2 q = transformed.xy - rig.yz;
    transformed.xy = rig.yz + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  } else if (kind < 2.5) {
    vSkin.x += iMove.x * rig.w;
  } else if (kind < 3.5) {
    float reach = floor(rig.w / 10.0) / 100.0;
    float a = sin(iMove.x * 4.2 + mod(rig.w, 10.0)) * reach * iMove.y;
    vec2 q = transformed.xy - rig.yz;
    transformed.xy = rig.yz + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
    transformed.y += max(0.0, a * 0.12);
  } else if (kind < 4.5) {
    float a = uTime * running * rig.w * 6.2831853;
    vec2 q = transformed.xz - rig.yz;
    transformed.xz = rig.yz + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  } else if (kind < 5.5) {
    float a = uTime * rig.w * 6.2831853;
    vec2 q = vec2(transformed.y - rig.y, transformed.z);
    transformed.yz = vec2(rig.y, 0.0) + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  } else if (kind < 6.5) {
    transformed.x -= iMove.z;
  } else if (kind > 10.5) {
    float a = sin(uTime * rig.w * 6.2831853) * 0.24 * running;
    vec2 q = transformed.xy - rig.yz;
    transformed.xy = rig.yz + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  } else {
    // A soldier's step: one leg swings forward and bends while the other bears him.
    float reach = floor(rig.w / 10.0) / 100.0;
    float step = iMove.x * 4.2 + mod(rig.w, 10.0);
    float a = sin(step) * reach * iMove.y;
    float hip = rig.z;
    if (kind < 8.5) {
      if (kind > 7.5) {
        vec2 knee = vec2(rig.y, rig.z * ${KNEE.toFixed(2)});
        float bend = -max(0.0, cos(step)) * 1.15 * iMove.y;
        vec2 q = transformed.xy - knee;
        transformed.xy = knee + vec2(q.x * cos(bend) - q.y * sin(bend), q.x * sin(bend) + q.y * cos(bend));
      }
      vec2 q = transformed.xy - rig.yz;
      transformed.xy = rig.yz + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
    } else {
      if (kind > 9.5) {
        vec2 q = transformed.xy - rig.yz;
        transformed.xy = rig.yz + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
        hip *= ${HIP.toFixed(1)};
      }
      transformed.x -= iMove.z * 0.22;
    }
    transformed.y -= hip * (1.0 - cos(a));
  }
}
${CUT}float code = mod(paint.a, 4.0);
vTint = code < 0.5 ? paint.rgb : paint.rgb * (code < 1.5 ? instanceColor : iTrim);
// Painted metal is a little dull, and dusty lower down.
if (code > 0.5) {
  vTint = mix(vec3(dot(vTint, vec3(0.3, 0.55, 0.15))), vTint, 0.93);
  vTint = mix(vTint, vec3(0.3, 0.25, 0.18), 0.2 * (1.0 - smoothstep(0.1, 1.0, position.y)) * step(paint.a, 3.5));
}
vGlow = step(3.5, paint.a) * running;
// Darker toward the ground, where less of the sky reaches.
vLow = 0.8 + 0.2 * smoothstep(0.0, 0.75, position.y);
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform mediump sampler2DArray uSkins;
uniform mediump sampler2DArray uBumps;
varying vec3 vSkin;
varying vec3 vTint;
varying float vGlow;
varying float vLow;
`;

/** Small bumps of the surface (dents, seams, folds) tilt the way it faces. */
const BUMP = /* glsl */ `
{
  vec2 tilt = texture(uBumps, vec3(vSkin.xy, floor(vSkin.z + 0.5))).rg * 2.0 - 1.0;
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec2 ux = dFdx(vSkin.xy), uy = dFdy(vSkin.xy);
  vec3 qx = cross(py, normal), qy = cross(normal, px);
  vec3 along = qx * ux.x + qy * uy.x;
  vec3 up = qx * ux.y + qy * uy.y;
  float most = max(dot(along, along), dot(up, up));
  if (most > 0.0) normal = normalize(normal + (along * tilt.x + up * tilt.y) * inversesqrt(most) * faceDirection);
}
`;

/** The sky and the ground, mirrored in whatever shines. */
const MIRROR = /* glsl */ `
{
  vec3 eye = normalize(vViewPosition);
  vec3 r = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
  vec3 far = mix(vec3(0.17, 0.15, 0.12), vec3(0.7, 0.76, 0.82), smoothstep(-0.12, 0.12, r.y));
  far = mix(far, vec3(0.26, 0.42, 0.68), smoothstep(0.1, 0.9, r.y));
  float rim = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 4.0);
  float much = surface.a * (0.13 + 0.75 * rim) * vLow * (1.0 - vGlow);
  outgoingLight = mix(outgoingLight, far * (0.55 + 0.45 * vTint / max(0.2, max(vTint.r, max(vTint.g, vTint.b)))), clamp(much, 0.0, 0.8));
}
#include <opaque_fragment>
`;

/** The time all rotors and drills turn by, in seconds. */
export const kitTime = { value: 0 };

/** The one material of all models. */
export function kitMaterial(): THREE.MeshPhongMaterial {
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x9a9488, shininess: 38 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSkins = { value: skins() };
    shader.uniforms.uBumps = { value: bumps() };
    shader.uniforms.uTime = kitTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`).replace('#include <begin_vertex>', VERTEX_RIG);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', 'vec4 surface = texture(uSkins, vec3(vSkin.xy, floor(vSkin.z + 0.5)));\ndiffuseColor.rgb = vTint * surface.rgb * vLow * (1.0 - vGlow);')
      .replace('#include <normal_fragment_maps>', BUMP)
      .replace('#include <opaque_fragment>', MIRROR)
      .replace('#include <specularmap_fragment>', 'float specularStrength = surface.a * vLow;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vTint * surface.rgb * vGlow * 1.5;');
  };
  m.customProgramCacheKey = () => 'kit';
  return m;
}

/** What shadows are drawn with: a building going up throws no more shadow than there is of it. */
let shadowMaterial: THREE.MeshDepthMaterial | null = null;
function kitShadow(): THREE.MeshDepthMaterial {
  if (shadowMaterial) return shadowMaterial;
  shadowMaterial = new THREE.MeshDepthMaterial();
  shadowMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iMove;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${CUT}`);
  };
  shadowMaterial.customProgramCacheKey = () => 'kit shadow';
  return shadowMaterial;
}

/** What a vehicle leaves on the ground: the tracks of its treads or tyres, so many tiles wide. */
export interface Gear {
  tracked: boolean;
  wide: number;
}

/** The running gear of a model, or null when it has none. */
export function gearOf(g: THREE.BufferGeometry): Gear | null {
  const rig = g.getAttribute('rig');
  const pos = g.getAttribute('position');
  let tracked = false;
  let wide = 0;
  for (let k = 0; k < rig.count; k++) {
    const kind = rig.getX(k);
    if (kind !== RIG_WHEEL && kind !== RIG_TRACK) continue;
    tracked ||= kind === RIG_TRACK;
    wide = Math.max(wide, Math.abs(pos.getZ(k)) * 2);
  }
  return wide > 0 ? { tracked, wide } : null;
}

/** For ModelMesh.next: a building at work, and one that is switched off. */
export const RUNNING = 1;
export const OUT = 2;

/** All units (or buildings) of one kind: each with its place, its colours and how it moves. */
export class ModelMesh {
  readonly mesh: THREE.InstancedMesh;
  private trims!: THREE.InstancedBufferAttribute;
  private moves!: THREE.InstancedBufferAttribute;
  private readonly ranges: readonly Range[];
  private level = 0;
  count = 0;

  /**
   * `levels` is the same thing in several levels of detail, the finest first. Shadows are only outlines, so they are
   * drawn from level `shadow` when that is simpler than the one shown.
   */
  constructor(
    levels: Levels,
    material: THREE.Material,
    room = 16,
    shadow = 0,
  ) {
    this.ranges = levels.ranges;
    this.mesh = new THREE.InstancedMesh(levels.shape, material, room);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.customDepthMaterial = kitShadow();
    this.mesh.visible = false;
    // The renderer calls these just before it draws the mesh, into the picture and into the shadows.
    this.mesh.onBeforeRender = () => this.use(this.level);
    this.mesh.onBeforeShadow = () => this.use(Math.max(this.level, shadow));
    this.grow(room);
  }

  private use(level: number): void {
    const [first, count] = this.ranges[Math.min(level, this.ranges.length - 1)]!;
    this.mesh.geometry.setDrawRange(first, count);
  }

  /** Makes room for at least `count`, keeping what is there. */
  private grow(count: number): void {
    const old = this.mesh.instanceMatrix.array as Float32Array;
    const colours = this.mesh.instanceColor?.array as Float32Array | undefined;
    const [trims, moves] = [this.trims?.array as Float32Array | undefined, this.moves?.array as Float32Array | undefined];
    if (this.trims) this.mesh.dispose();
    const make = (size: number, from?: Float32Array): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
      if (from) (a.array as Float32Array).set(from.subarray(0, count * size));
      return a;
    };
    this.mesh.instanceMatrix = make(16, old);
    this.mesh.instanceColor = make(3, colours);
    this.trims = make(3, trims);
    this.moves = make(3, moves);
    this.mesh.geometry.setAttribute('iTrim', this.trims);
    this.mesh.geometry.setAttribute('iMove', this.moves);
  }

  begin(level = 0): void {
    this.count = 0;
    this.setLevel(level);
  }

  /** Switches between the levels of detail (0 the finest), keeping what it shows. */
  setLevel(level: number): void {
    this.level = level;
  }

  /** A place for one more: the array its matrix goes into, and where. */
  next(colour: THREE.Color, trim: THREE.Color, driven = 0, moving = 0, kick = 0): [Float32Array, number] {
    if (this.count >= this.mesh.instanceMatrix.count) this.grow(this.count * 2);
    const k = this.count++;
    colour.toArray(this.mesh.instanceColor!.array as Float32Array, k * 3);
    trim.toArray(this.trims.array as Float32Array, k * 3);
    (this.moves.array as Float32Array).set([driven, moving, kick], k * 3);
    return [this.mesh.instanceMatrix.array as Float32Array, k];
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!, this.trims, this.moves]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
