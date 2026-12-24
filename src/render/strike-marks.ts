import * as THREE from 'three';
import { BUILDINGS } from '../sim/catalog';
import { MAX_STRIKES, STRIKE_STRIDE } from '../sim/strikes';

/**
 * What Capstone strikes leave on the ground: the marked square everyone sees before
 * one hits, the square being aimed at, the slug on its way down, and rubble after a quake.
 */

const SUB = 1024;
/** The largest square is 10 x 10 tiles; one more square is for aiming. */
const MAX_TILES = (MAX_STRIKES + 1) * 100;
const ROCKS_PER_TILE = 3;
const MAX_ROCKS = 4 * 36 * ROCKS_PER_TILE;
const WARNING = new THREE.Color(0xff3b26);
const AIMING = new THREE.Color(0xffb03a);
/** The slug is seen for its last moments, coming down from this high (tiles). */
const FALL_MS = 700;
const FALL_FROM = 26;
/** Rubble sinks away at the end. */
const SINK_MS = 2500;

interface Mark {
  kind: string;
  tiles: number;
  x: number;
  z: number;
  /** When it hits and when it is over (performance.now() values). */
  hits: number;
  ends: number;
}

export class StrikeMarks {
  private readonly sheet: THREE.InstancedMesh;
  private readonly slugs: THREE.InstancedMesh;
  private readonly rocks: THREE.InstancedMesh;
  private marks: Mark[] = [];
  private aim: { tx: number; ty: number; tiles: number } | null = null;
  private readonly tmp = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private readonly axis = new THREE.Vector3(0.6, 0.64, 0.48);

  constructor(
    scene: THREE.Scene,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, capacity);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    this.sheet = make(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }),
      MAX_TILES,
    );
    for (let k = 0; k < MAX_TILES; k++) this.sheet.setColorAt(k, WARNING);
    this.sheet.renderOrder = 2; // over the fog
    this.slugs = make(new THREE.IcosahedronGeometry(1.25, 1), new THREE.MeshLambertMaterial({ color: 0x5b5550 }), MAX_STRIKES);
    this.rocks = make(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x857c70 }), MAX_ROCKS);
  }

  /** The strikes under way at rules update `tick`, or null for none; an update lasts `updateMs`. */
  set(buf: Int32Array | null, tick: number, now: number, updateMs: number): void {
    this.marks = [];
    for (let o = 0; buf && o < buf.length; o += STRIKE_STRIDE) {
      const s = BUILDINGS[buf[o]!]!.strike!;
      this.marks.push({ kind: s.kind, tiles: s.tiles, x: buf[o + 2]! / SUB, z: buf[o + 3]! / SUB, hits: now + (buf[o + 4]! - tick) * updateMs, ends: now + (buf[o + 5]! - tick) * updateMs });
    }
  }

  /** The square being aimed at, by its top-left tile, or null. */
  setAim(aim: { tx: number; ty: number; tiles: number } | null): void {
    this.aim = aim;
  }

  /** The tiles under a plume now, as `use(x, y)`. */
  plumes(now: number, use: (tx: number, ty: number) => void): void {
    for (const m of this.marks) {
      if (m.kind !== 'plume' || now < m.hits) continue;
      for (let k = 0; k < m.tiles * m.tiles; k++) use(m.x - m.tiles / 2 + (k % m.tiles), m.z - m.tiles / 2 + Math.floor(k / m.tiles));
    }
  }

  /** Marked squares now, with the one being aimed at. */
  get shown(): number {
    return this.marks.length + (this.aim ? 1 : 0);
  }

  draw(now: number): void {
    let tiles = 0;
    let slugs = 0;
    let rocks = 0;
    const lay = (x0: number, z0: number, n: number, colour: THREE.Color, beat: number): void => {
      for (let k = 0; k < n * n && tiles < MAX_TILES; k++) {
        const [cx, cz] = [k % n, Math.floor(k / n)];
        const edge = cx === 0 || cz === 0 || cx === n - 1 || cz === n - 1;
        const [x, z] = [x0 + cx + 0.5, z0 + cz + 0.5];
        this.tmp.makeScale(0.94, 1, 0.94).setPosition(x, this.heightAt(x, z) + 0.14, z);
        this.sheet.setMatrixAt(tiles, this.tmp);
        this.sheet.setColorAt(tiles++, this.col.copy(colour).multiplyScalar(edge ? 1 : beat));
      }
    };
    if (this.aim) lay(this.aim.tx, this.aim.ty, this.aim.tiles, AIMING, 0.7);
    for (const m of this.marks) {
      const [x0, z0] = [m.x - m.tiles / 2, m.z - m.tiles / 2];
      if (now < m.hits) {
        lay(x0, z0, m.tiles, WARNING, 0.55 + 0.35 * Math.sin(now * 0.012));
        const left = (m.hits - now) / FALL_MS;
        if (m.kind === 'slug' && left < 1 && slugs < MAX_STRIKES) {
          this.quat.setFromAxisAngle(this.axis, now * 0.008);
          this.pos.set(m.x - left * 9, this.heightAt(m.x, m.z) + 1 + left * FALL_FROM, m.z);
          this.slugs.setMatrixAt(slugs++, this.tmp.compose(this.pos, this.quat, this.scl.set(1, 1, 1)));
        }
      } else if (m.kind === 'quake') {
        const up = Math.min(1, Math.max(0, (m.ends - now) / SINK_MS));
        for (let k = 0; k < m.tiles * m.tiles * ROCKS_PER_TILE && rocks < MAX_ROCKS; k++) {
          // Scattered, but the same way every frame.
          const [a, b, c] = [(k * 0.618) % 1, (k * 0.414) % 1, (k * 0.732) % 1];
          const x = x0 + a * m.tiles;
          const z = z0 + ((k + b) / (m.tiles * m.tiles * ROCKS_PER_TILE)) * m.tiles;
          const s = 0.18 + c * 0.32;
          this.quat.setFromAxisAngle(this.axis, k * 1.7);
          this.pos.set(x, this.heightAt(x, z) + s * 0.25 - (1 - up) * 0.6, z);
          this.rocks.setMatrixAt(rocks++, this.tmp.compose(this.pos, this.quat, this.scl.set(s * 1.5, s, s * 1.2)));
        }
      }
    }
    for (const [m, n] of [
      [this.sheet, tiles],
      [this.slugs, slugs],
      [this.rocks, rocks],
    ] as const) {
      m.visible = n > 0;
      if (n === 0) continue;
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
    if (tiles > 0) this.sheet.instanceColor!.needsUpdate = true;
  }
}
