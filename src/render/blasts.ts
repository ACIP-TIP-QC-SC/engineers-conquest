import * as THREE from 'three';
import { type Effects, FILM_BLAST, FILM_BURST, FILM_FLAMES, FILM_FUEL, FILM_LIGHTNING, FILM_MUZZLE, FILM_PULSE, FILM_SHRAPNEL, FILM_SPLASH, FILM_STATIC, FILM_TOXIC, FILM_WRECK, MARK_SCORCH, PUFF_CHIP, PUFF_FIRE, PUFF_FLASH, PUFF_GLOW, PUFF_RING, PUFF_SMOKE, PUFF_SPARK } from './effects';

/** What shots, hits, explosions, fires and dust are made of, in puffs and marks. Times in ms, places in tiles; y is up. */

const c = (hex: number): THREE.Color => new THREE.Color(hex);
const WHITE_HOT = c(0xfff2c8);
const YELLOW = c(0xffc648);
const FLAME = c(0xffaa38);
const ORANGE = c(0xff7a1e);
const EMBER = c(0x5a1a08);
const SOOT = c(0x24211f);
const GREY = c(0x6e6a66);
const PALE = c(0xb9b5ae);
const CHIPS = c(0x4a443e);
const BLUE = c(0x8fdcff);
const DEEP_BLUE = c(0x2a6cff);
const ACID = c(0xb8f03a);
const ACID_DARK = c(0x5c8a1c);

/** A number in [-1, 1), different each time. (Only for the look of things: the rules never see it.) */
const any = (): number => Math.random() * 2 - 1;
const some = (from: number, to: number): number => from + Math.random() * (to - from);

export class Blasts {
  /** The colour of the ground's dust, by map. */
  readonly dustColour = c(0xa8946e);
  /** With few puffs, for slower devices. */
  few = false;

  constructor(
    private readonly fx: Effects,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  private times(n: number): number {
    return this.few ? Math.ceil(n * 0.4) : n;
  }

  /** The flash at the end of a barrel, fired along (dx, dz). `power` is 0.3 for a rifle and 1 to 2 for cannons. */
  muzzle(x: number, y: number, z: number, dx: number, dz: number, power: number, now: number, blue = false): void {
    const l = Math.hypot(dx, dz) || 1;
    const [ux, uz] = [dx / l, dz / l];
    this.fx.add({ look: PUFF_FLASH, x: x + ux * power * 0.25, y, z: z + uz * power * 0.25, start: now, life: 70 + power * 30, from: 0.5 + power * 0.7, to: 0.3 + power * 1.1, colour: blue ? BLUE : WHITE_HOT, then: blue ? DEEP_BLUE : ORANGE, light: 1 });
    if (power < 0.6) return;
    if (!blue) this.fx.play({ look: FILM_MUZZLE, x, y, z, size: 0.7 + power * 0.95, start: now, life: 260 + power * 90, light: 0.9, along: [ux, uz] });
    this.fx.add({ look: PUFF_GLOW, x, y, z, start: now, life: 130, from: power * 2.6, to: power * 1.2, colour: blue ? DEEP_BLUE : ORANGE, light: 1, cover: 0.5 });
    for (let k = 0; k < this.times(3); k++) {
      const v = some(1, 3) * power;
      this.fx.add({ look: PUFF_SMOKE, x: x + ux * 0.2, y, z: z + uz * 0.2, vx: ux * v + any() * 0.4, vy: some(0.1, 0.5), vz: uz * v + any() * 0.4, drag: 3.5, start: now + k * 20, life: some(500, 950), from: 0.25 * power, to: some(0.8, 1.2) * power, colour: PALE, cover: 0.4, spin: any() });
    }
  }

  /** A small hit: sparks and a wisp of dust. */
  ping(x: number, y: number, z: number, start: number, colour = YELLOW): void {
    this.fx.add({ look: PUFF_FLASH, x, y, z, start, life: 80, from: 0.45, to: 0.2, colour: WHITE_HOT, light: 1 });
    for (let k = 0; k < this.times(2); k++) this.fx.add({ look: PUFF_SPARK, x, y, z, vx: any() * 3, vy: some(1, 3.5), vz: any() * 3, fall: 9, start, life: some(180, 340), from: 0.16, to: 0.08, colour, then: ORANGE, light: 1 });
    this.fx.add({ look: PUFF_SMOKE, x, y, z, vy: 0.6, drag: 2, start, life: 420, from: 0.2, to: 0.7, colour: this.dustColour, cover: 0.35, spin: any() });
  }

  /** Flak bursting in the air. */
  flak(x: number, y: number, z: number, start: number): void {
    this.fx.add({ look: PUFF_FIRE, x, y, z, start, life: 130, from: 0.4, to: 1, colour: YELLOW, then: ORANGE, light: 0.9 });
    for (let k = 0; k < this.times(3); k++) this.fx.add({ look: PUFF_SMOKE, x: x + any() * 0.3, y: y + any() * 0.3, z: z + any() * 0.3, vx: any() * 0.5, vy: 0.2, vz: any() * 0.5, start: start + 40, life: some(500, 900), from: 0.4, to: 1.1, colour: SOOT, then: GREY, cover: 0.7, spin: any() });
  }

  /** Drops of acid where a shot of it lands. */
  acid(x: number, y: number, z: number, size: number, start: number): void {
    this.fx.play({ look: FILM_SPLASH, x, y, z, size: size * 2.3, start, life: 1300, light: 0.4 });
    this.fx.add({ look: PUFF_GLOW, x, y: y + 0.2, z, start, life: 260, from: size * 1.2, to: size * 2.2, colour: ACID_DARK, light: 1, cover: 0.6 });
    for (let k = 0; k < this.times(7); k++) this.fx.add({ look: PUFF_CHIP, x, y: y + 0.2, z, vx: any() * 2.6 * size, vy: some(1.5, 4), vz: any() * 2.6 * size, fall: 9, start, life: some(350, 600), from: some(0.14, 0.26), to: 0.08, colour: ACID, spin: any() * 6 });
    for (let k = 0; k < this.times(4); k++) this.fx.add({ look: PUFF_SMOKE, x: x + any() * 0.3, y: y + 0.2, z: z + any() * 0.3, vx: any(), vy: some(0.3, 0.8), vz: any(), drag: 2, start, life: some(500, 900), from: 0.4 * size, to: 1.3 * size, colour: ACID, then: ACID_DARK, cover: 0.55, spin: any() });
  }

  /** An explosion `size` tiles or so wide, over ground at `ground`. */
  explode(x: number, y: number, z: number, size: number, start: number, kind: 'any' | 'fuel' | 'wreck' = 'any'): void {
    const fx = this.fx;
    const ground = this.heightAt(x, z);
    const s = Math.sqrt(size);
    const aloft = y - ground > 1.4;
    const look = kind === 'wreck' ? FILM_WRECK : kind === 'fuel' ? FILM_FUEL : size < 0.75 ? FILM_BURST : aloft || Math.random() < 0.3 ? FILM_SHRAPNEL : FILM_BLAST;
    // Its foot on the ground, unless it bursts in the air.
    fx.play({ look, x, y: aloft ? y - size : ground + 0.05, z, size: size * (look === FILM_BURST ? 2.9 : 3.5), start, life: some(780, 980) * s, light: 0.8, rise: size * 0.25 });
    fx.add({ look: PUFF_GLOW, x, y: y + 0.3, z, start, life: 240 + size * 110, from: size * 3.6, to: size * 2, colour: ORANGE, light: 1, cover: 0.75 });
    fx.add({ look: PUFF_FLASH, x, y: y + 0.2, z, start, life: 110, from: size * 1.3, to: size * 2.3, colour: WHITE_HOT, then: YELLOW, light: 1 });
    for (let k = 0; k < this.times(3 + size * 2); k++) {
      const [ax, az] = [any(), any()];
      fx.add({ look: PUFF_FIRE, x: x + ax * size * 0.25, y: y + some(0, 0.3) * size, z: z + az * size * 0.25, vx: ax * 2.4 * s, vy: some(0.6, 2.6) * s, vz: az * 2.4 * s, drag: 3.2, start: start + some(0, 60), life: some(280, 560) * s, from: size * 0.35, to: some(0.8, 1.3) * size, colour: FLAME, then: EMBER, light: 0.45, spin: any() * 2 });
    }
    for (let k = 0; k < this.times(4 + size * 3); k++) {
      const [ax, az] = [any(), any()];
      fx.add({ look: PUFF_SMOKE, x: x + ax * size * 0.3, y: y + some(0.1, 0.5) * size, z: z + az * size * 0.3, vx: ax * 1.3 * s, vy: some(0.7, 1.9) * s, vz: az * 1.3 * s, drag: 1.5, start: start + some(70, 240), life: some(900, 1700) * s, from: size * 0.5, to: some(1.3, 2) * size, colour: SOOT, then: GREY, cover: 0.72, spin: any() * 0.8 });
    }
    this.sparks(x, y + 0.2, z, 5 + size * 4, 5.5 * s, start);
    for (let k = 0; k < this.times(3 + size * 3); k++) fx.add({ look: PUFF_CHIP, x, y: y + 0.2, z, vx: any() * 4 * s, vy: some(3, 6.5) * s, vz: any() * 4 * s, fall: 11, start, life: some(500, 950), from: some(0.12, 0.28) * s, to: 0.1, colour: CHIPS, spin: any() * 9 });
    if (aloft) return;
    if (size > 1.2) fx.add({ look: PUFF_RING, x, y: ground + 0.3, z, start, life: 380, from: size, to: size * 3.4, colour: this.dustColour, cover: 0.5 });
    this.fx.mark(MARK_SCORCH, x, z, any(), any(), size * 2, size * 2, start, 45_000, 0.9);
  }

  sparks(x: number, y: number, z: number, n: number, fast: number, start: number, colour = YELLOW, then = ORANGE): void {
    for (let k = 0; k < this.times(n); k++) this.fx.add({ look: PUFF_SPARK, x, y, z, vx: any() * fast, vy: some(0.3, 1.1) * fast, vz: any() * fast, drag: 0.6, fall: 9, start, life: some(260, 700), from: some(0.14, 0.24), to: 0.06, colour, then, light: 1 });
  }

  /** A soldier falls. */
  fallen(x: number, z: number, start: number): void {
    const y = this.heightAt(x, z);
    for (let k = 0; k < this.times(4); k++) this.fx.add({ look: PUFF_SMOKE, x: x + any() * 0.2, y: y + 0.3, z: z + any() * 0.2, vx: any() * 0.8, vy: some(0.3, 0.9), vz: any() * 0.8, drag: 2.4, start, life: some(450, 800), from: 0.3, to: 1, colour: this.dustColour, cover: 0.5, spin: any() });
    this.sparks(x, y + 0.4, z, 3, 2.4, start);
  }

  /** A building of `w` by `d` tiles comes down. */
  collapse(x: number, z: number, w: number, d: number, start: number): void {
    const y = this.heightAt(x, z);
    const big = Math.max(w, d);
    if (big < 2) {
      this.earth(x, z, 0.8, start, PALE);
      this.sparks(x, y + 0.5, z, 4, 3, start);
      return;
    }
    // One blast after another over the whole of it, then the largest in the middle.
    for (let k = 0; k < big; k++) this.explode(x + any() * w * 0.33, y + some(0.3, 1.2), z + any() * d * 0.33, some(0.7, 1.1), start + k * 90);
    this.explode(x, y + 0.7, z, big * 0.62, start + big * 80, 'fuel');
    const falls = start + big * 80 + 120;
    for (let k = 0; k < this.times(8 + big * 4); k++) {
      const a = k * 2.4;
      const r = 1.6 + big * 0.7;
      this.fx.add({ look: PUFF_SMOKE, x: x + Math.cos(a) * w * 0.35, y: y + 0.4, z: z + Math.sin(a) * d * 0.35, vx: Math.cos(a) * r, vy: some(0.3, 1.4), vz: Math.sin(a) * r, drag: 1.6, start: falls + some(0, 200), life: some(1400, 2800), from: 1, to: some(2.2, 3.4), colour: this.dustColour, then: PALE, cover: 0.62, spin: any() * 0.6 });
    }
    for (let k = 0; k < this.times(6 * big); k++) this.fx.add({ look: PUFF_CHIP, x: x + any() * w * 0.4, y: y + some(0.4, 1.6), z: z + any() * d * 0.4, vx: any() * 4.5, vy: some(2, 7), vz: any() * 4.5, fall: 10, start: falls - 80, life: some(700, 1300), from: some(0.2, 0.5), to: 0.15, colour: k % 2 ? CHIPS : GREY, spin: any() * 8 });
    this.fx.mark(MARK_SCORCH, x, z, 1, 0.1, w * 1.5, d * 1.5, falls, 90_000);
  }

  /** Earth thrown up round (x, z), `size` tiles or so wide. */
  earth(x: number, z: number, size: number, start: number, colour = this.dustColour): void {
    const y = this.heightAt(x, z);
    const s = Math.sqrt(size);
    for (let k = 0; k < this.times(7 + size * 4); k++) {
      const a = k * 2.4;
      const r = some(0.8, 2.6) * s;
      this.fx.add({ look: PUFF_SMOKE, x: x + any() * size * 0.3, y: y + 0.15, z: z + any() * size * 0.3, vx: Math.cos(a) * r, vy: some(0.8, 2.8) * s, vz: Math.sin(a) * r, drag: 2, fall: 1.5, start: start + some(0, 90), life: some(700, 1300) * s, from: 0.5 * size, to: some(1, 1.6) * size, colour, cover: 0.7, spin: any() });
    }
    for (let k = 0; k < this.times(4 + size * 4); k++) this.fx.add({ look: PUFF_CHIP, x, y: y + 0.2, z, vx: any() * 3 * s, vy: some(3, 6) * s, vz: any() * 3 * s, fall: 12, start, life: some(450, 850), from: some(0.12, 0.3) * s, to: 0.1, colour: CHIPS, spin: any() * 8 });
  }

  /** One moment of a fire `size` tiles wide; call it a dozen times a second. */
  burn(x: number, y: number, z: number, size: number, now: number): void {
    this.fx.add({ look: PUFF_FIRE, x: x + any() * size * 0.25, y, z: z + any() * size * 0.25, vx: any() * 0.2, vy: some(0.7, 1.5) * Math.sqrt(size), vz: any() * 0.2, start: now, life: some(380, 680), from: size * 0.75, to: size * 0.25, colour: FLAME, then: ORANGE, light: 0.6, spin: any() });
    if (Math.random() < 0.18) this.sparks(x, y + 0.2, z, 1, 1.8, now);
  }

  /** One moment of smoke rising from something. `dark` from 0 (steam) to 1 (a fire). */
  smoke(x: number, y: number, z: number, size: number, dark: number, now: number): void {
    const colour = dark > 0.66 ? SOOT : dark > 0.33 ? GREY : PALE;
    this.fx.add({ look: PUFF_SMOKE, x: x + any() * 0.08, y, z: z + any() * 0.08, vx: 0.28 + any() * 0.12, vy: some(0.75, 1.1), vz: -0.12 + any() * 0.12, drag: 0.35, start: now, life: some(1500, 2600), from: size * 0.45, to: size * some(1.5, 2.2), colour, then: dark > 0.66 ? GREY : PALE, cover: 0.25 + dark * 0.35, spin: any() * 0.5 });
  }

  /** The dust behind a moving vehicle. */
  dust(x: number, z: number, size: number, now: number): void {
    this.fx.add({ look: PUFF_SMOKE, x: x + any() * 0.3, y: this.heightAt(x, z) + 0.12, z: z + any() * 0.3, vx: any() * 0.3, vy: some(0.15, 0.4), vz: any() * 0.3, drag: 1, start: now, life: some(600, 1200), from: size * 0.35, to: size * some(0.9, 1.4), colour: this.dustColour, cover: 0.3, spin: any() * 0.6 });
  }

  /** A puff on its way from one spot to another within `life`, as from a spray. */
  spurt(from: readonly [number, number, number], to: readonly [number, number, number], size: number, start: number, life: number, colour: THREE.Color): void {
    const t = life / 1000;
    const drag = 2.2 / t;
    const go = (1 - Math.exp(-drag * t)) / drag;
    const [vx, vy, vz] = [0, 1, 2].map((k) => (to[k]! - from[k]!) / go) as [number, number, number];
    this.fx.add({ look: PUFF_SMOKE, x: from[0], y: from[1], z: from[2], vx, vy, vz, drag, start, life: life * 1.25, from: size * 0.25, to: size, colour, cover: 0.6, spin: any() });
  }

  /** A burst of poison, `size` tiles or so wide. */
  toxic(x: number, z: number, size: number, start: number): void {
    const y = this.heightAt(x, z);
    this.fx.play({ look: FILM_TOXIC, x, y: y + 0.05, z, size: size * 3, start, life: 1300, light: 0.4 });
    this.fx.add({ look: PUFF_GLOW, x, y: y + 0.4, z, start, life: 420, from: size * 2, to: size * 3.4, colour: ACID_DARK, light: 1, cover: 0.7 });
  }

  /** Where electricity strikes: a star of small bolts, `size` tiles wide. */
  shock(x: number, y: number, z: number, size: number, start: number): void {
    this.fx.play({ look: FILM_STATIC, x, y: y - size * 0.4, z, size, start, life: 520, light: 1 });
    this.fx.add({ look: PUFF_GLOW, x, y, z, start, life: 200, from: size * 1.6, to: size * 0.8, colour: DEEP_BLUE, light: 1, cover: 0.7 });
  }

  /** A ring of electricity running out over the ground to `size` tiles across. */
  pulse(x: number, y: number, z: number, size: number, start: number, life: number): void {
    this.fx.play({ look: FILM_PULSE, x, y, z, size, start, life, light: 1, flat: true });
    this.fx.add({ look: PUFF_GLOW, x, y: y + 0.3, z, start, life: life * 0.5, from: size * 0.7, to: size * 0.4, colour: DEEP_BLUE, light: 1, cover: 0.6 });
  }

  /** Lightning from the sky, `tall` tiles high. */
  strike(x: number, z: number, tall: number, start: number): void {
    const y = this.heightAt(x, z);
    this.fx.play({ look: FILM_LIGHTNING, x, y, z, size: tall, start, life: 900, light: 1 });
    this.shock(x, y + 0.6, z, tall * 0.35, start + 60);
    this.fx.mark(MARK_SCORCH, x, z, any(), any(), tall * 0.25, tall * 0.25, start, 45_000, 0.8);
  }

  /** Flames over something `size` tiles wide, for as long as `life`: call again before they are over. */
  flames(x: number, y: number, z: number, size: number, start: number, life: number): void {
    this.fx.play({ look: FILM_FLAMES, x, y: y - size * 0.1, z, size, start, life, light: 0.6, cover: 0.92 });
  }

  /** Blue sparks from something switched off, or being welded. */
  crackle(x: number, y: number, z: number, now: number): void {
    this.fx.add({ look: PUFF_FLASH, x, y, z, start: now, life: 90, from: 0.6, to: 0.2, colour: BLUE, light: 1 });
    this.sparks(x, y, z, 4, 2.4, now, BLUE, DEEP_BLUE);
  }
}

