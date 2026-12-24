/**
 * Every sound effect of the game, made by code: no recordings, nothing of anyone else's.
 * Each recipe fills one array of samples (-1..1). They are cooked once, in a worker
 * (synth.worker.ts), when the game may first make a sound.
 */

export const RATE = 32_000;

/** A generator of numbers in [0, 1) that starts at the same place every time. */
function rand(seed: number): () => number {
  let s = (seed * 2654435761 + 12345) >>> 0;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

type Curve = (t: number) => number;
const TAU = Math.PI * 2;

/** Falls away: 1 at the start, about 0.05 after `s` seconds. */
const fall =
  (s: number, rise = 0.002): Curve =>
  (t) =>
    Math.min(1, t / rise) * Math.exp((-3 * t) / s);
/** Glides from one value to another within `s` seconds. */
const glide =
  (from: number, to: number, s: number): Curve =>
  (t) =>
    to + (from - to) * Math.exp((-4 * t) / s);

/** A track of sound that recipes add their layers to. */
export class Track {
  readonly data: Float32Array;

  constructor(
    readonly seconds: number,
    private readonly seed: number,
  ) {
    this.data = new Float32Array(Math.round(seconds * RATE));
  }

  /** A tone whose pitch and loudness follow curves. `shape` bends the sine: 0 pure, 1 rough. */
  tone(pitch: Curve | number, loud: Curve, shape = 0, at = 0, seconds = this.seconds - at): this {
    const n0 = Math.round(at * RATE);
    const n1 = Math.min(this.data.length, n0 + Math.round(seconds * RATE));
    let phase = 0;
    for (let n = n0; n < n1; n++) {
      const t = (n - n0) / RATE;
      phase += (typeof pitch === 'number' ? pitch : pitch(t)) / RATE;
      const s = Math.sin(phase * TAU);
      this.data[n]! += (shape ? Math.tanh(s * (1 + shape * 6)) * (1 - shape * 0.35) : s) * loud(t);
    }
    return this;
  }

  /** Two tones, one bending the other: bells, zaps, metal. */
  bell(pitch: Curve | number, ratio: number, depth: Curve | number, loud: Curve, at = 0): this {
    let a = 0;
    let b = 0;
    for (let n = Math.round(at * RATE); n < this.data.length; n++) {
      const t = n / RATE - at;
      const f = typeof pitch === 'number' ? pitch : pitch(t);
      a += f / RATE;
      b += (f * ratio) / RATE;
      this.data[n]! += Math.sin(a * TAU + (typeof depth === 'number' ? depth : depth(t)) * Math.sin(b * TAU)) * loud(t);
    }
    return this;
  }

  /** Noise between two pitches; both may move. */
  noise(low: Curve | number, high: Curve | number, loud: Curve, at = 0, seconds = this.seconds - at, own = 0): this {
    const r = rand(this.seed * 31 + own * 7 + Math.round(at * 1000) + 1);
    const n0 = Math.round(at * RATE);
    const n1 = Math.min(this.data.length, n0 + Math.round(seconds * RATE));
    // Two filters in a row at each end.
    let [h1, h2, l1, l2] = [0, 0, 0, 0];
    let [kh, kl] = [0, 0];
    for (let n = n0; n < n1; n++) {
      const t = (n - n0) / RATE;
      if ((n - n0) % 32 === 0) {
        kh = 1 - Math.exp((-TAU * (typeof high === 'number' ? high : high(t))) / RATE);
        kl = 1 - Math.exp((-TAU * (typeof low === 'number' ? low : low(t))) / RATE);
      }
      h1 += (r() * 2 - 1 - h1) * kh;
      h2 += (h1 - h2) * kh;
      l1 += (h2 - l1) * kl;
      l2 += (h2 - l1 - l2) * kl;
      this.data[n]! += (h2 - l1 - l2) * loud(t) * 1.6;
    }
    return this;
  }

  /** `count` short clicks at random moments, fewer toward the end: debris, crackle, sizzle. */
  specks(count: number, low: number, high: number, loud: Curve, from = 0, to = this.seconds, own = 0): this {
    const r = rand(this.seed * 17 + own + 5);
    for (let k = 0; k < count; k++) {
      const at = from + (to - from) * r() ** 1.6;
      const pitch = low * (high / low) ** r();
      const long = 3 / pitch + 0.002 + r() * 0.01;
      const strong = loud(at) * (0.3 + 0.7 * r());
      this.tone(glide(pitch * 1.4, pitch, long), (t) => fall(long, 0.0004)(t) * strong, 0.2, at, long * 1.6);
    }
    return this;
  }

  /** The crack of something faster than sound: over in a thousandth of a second. */
  crack(loud: number, at = 0): this {
    return this.noise(2600, 15_000, (t) => loud * 2.4 * fall(0.006, 0.0002)(t), at, 0.02, 41).tone(glide(5200, 900, 0.003), (t) => loud * fall(0.007, 0.0002)(t), 0.6, at, 0.02);
  }

  /** Struck metal: a plate or a pipe rings in many tones at once, the high ones for the shortest time. */
  metal(pitch: number, seconds: number, loud: number, at = 0, own = 0): this {
    const r = rand(this.seed * 53 + own * 11 + 3);
    for (const [k, ratio] of [1, 1.51, 2.76, 3.9, 5.4, 7.2, 8.93].entries()) {
      const f = pitch * ratio * (0.985 + r() * 0.03);
      if (f > RATE * 0.42) break;
      const long = seconds / (1 + k * 0.7);
      const much = (loud * (0.55 + r() * 0.45)) / (1 + k * 0.55);
      this.tone(f, (t) => fall(long, 0.0004)(t) * much, 0, at, long * 2);
    }
    return this;
  }

  /** Makes one pitch stand out, as the barrel or the box a sound comes from does. `sharp` is 1 for a cupboard, 10 for a pipe. */
  ring(pitch: number, sharp: number, much: number): this {
    const w = (TAU * pitch) / RATE;
    const q = Math.sin(w) / (2 * sharp);
    const [b, a1, a2] = [q / (1 + q), (-2 * Math.cos(w)) / (1 + q), (1 - q) / (1 + q)];
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (let n = 0; n < this.data.length; n++) {
      const x = this.data[n]!;
      const y = b * x - b * x2 - a1 * y1 - a2 * y2;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      this.data[n] = x + y * much;
    }
    return this;
  }

  /** The place round it: many echoes that melt into one tail of about `seconds`, duller as they go. */
  room(seconds: number, much: number, dull = 0.45): this {
    const wet = new Float32Array(this.data.length);
    for (const ms of [29.7, 37.1, 41.1, 43.7]) {
      const d = Math.round((ms / 1000) * RATE);
      const back = 0.001 ** (ms / 1000 / seconds);
      const line = new Float32Array(d);
      let l = 0;
      for (let n = 0; n < wet.length; n++) {
        const out = line[n % d]!;
        l += (out - l) * (1 - dull);
        line[n % d] = this.data[n]! + l * back;
        wet[n]! += out * 0.25;
      }
    }
    for (const [ms, g] of [[5, 0.7], [1.7, 0.7]] as const) {
      const d = Math.round((ms / 1000) * RATE);
      const line = new Float32Array(d);
      for (let n = 0; n < wet.length; n++) {
        const old = line[n % d]!;
        const x = wet[n]! + old * -g;
        line[n % d] = x;
        wet[n] = old + x * g;
      }
    }
    for (let n = 0; n < wet.length; n++) this.data[n]! += wet[n]! * much;
    return this;
  }

  /** Harder: pushes everything against a soft ceiling. */
  drive(much: number): this {
    for (let n = 0; n < this.data.length; n++) this.data[n] = Math.tanh(this.data[n]! * much);
    return this;
  }

  /** A little of the sound again, later and duller: a wide open place. */
  echo(after: number, much: number, times = 3): this {
    const d = Math.round(after * RATE);
    for (let k = 1; k <= times; k++) {
      let l = 0;
      const own = 1 + k * 0.13;
      for (let n = Math.round(d * k * own); n < this.data.length; n++) {
        l += (this.data[n - Math.round(d * k * own)]! - l) * (0.35 / k);
        this.data[n]! += l * much ** k;
      }
    }
    return this;
  }

  /** Makes the loudest moment `peak`, and the last few moments fade to nothing. */
  done(peak: number): Float32Array {
    const a = this.data;
    let most = 1e-6;
    for (const v of a) most = Math.max(most, Math.abs(v));
    const end = Math.min(a.length, Math.round(0.015 * RATE));
    for (let n = 0; n < a.length; n++) a[n]! *= (peak / most) * Math.min(1, (a.length - n) / end);
    return a;
  }

  /** For sounds that go on: its end runs into its start. The last `over` seconds are folded in. */
  loop(peak: number, over: number): Float32Array {
    const cut = Math.round(over * RATE);
    const long = this.data.length - cut;
    const a = this.data.slice(0, long);
    for (let n = 0; n < cut; n++) {
      const p = n / cut;
      a[n] = this.data[n]! * Math.sin((p * Math.PI) / 2) + this.data[long + n]! * Math.cos((p * Math.PI) / 2);
    }
    let most = 1e-6;
    for (const v of a) most = Math.max(most, Math.abs(v));
    for (let n = 0; n < a.length; n++) a[n]! *= peak / most;
    return a;
  }
}

interface Recipe {
  /** How many different ones there are; one is picked each time. */
  takes: number;
  loop?: boolean;
  make: (take: number) => Float32Array;
}
const one = (makeIt: (seed: number) => Float32Array, takes = 1): Recipe => ({ takes, make: (k) => makeIt(k + 1) });
const loop = (makeIt: () => Float32Array): Recipe => ({ takes: 1, loop: true, make: makeIt });

/**
 * An explosion or a big gun: the crack, the blow in the chest, the roar that gets duller,
 * pieces coming down, and the land around that rolls it back.
 */
function boom(seed: number, seconds: number, low: number, bright: number, peak: number, pieces = 0): Float32Array {
  const r = rand(seed * 101);
  const f = low * (0.88 + r() * 0.28);
  const t = new Track(seconds, seed)
    .crack(0.9)
    .noise(300, glide(7000, 900, 0.05), (x) => fall(0.09, 0.0005)(x) * 1.3)
    .noise(30, glide(bright, 130, seconds * 0.4), (x) => fall(seconds * 0.5, 0.004)(x) * (1.7 + 0.35 * Math.sin(x * 47 + seed)), 0, seconds, 1)
    // Most of the roar lies where the small speakers of a tablet can still play it.
    .noise(190, glide(2400, 420, seconds * 0.3), (x) => fall(seconds * 0.42, 0.002)(x) * 2.1, 0, seconds, 3)
    .tone(glide(f * 4.2, f * 1.25, 0.09), (x) => fall(seconds * 0.4, 0.002)(x) * 0.62, 0.55)
    .tone(glide(f * 1.5, f * 0.62, 0.3), (x) => fall(seconds * 0.6, 0.02)(x) * 0.34)
    .drive(2);
  if (pieces) t.specks(pieces, 350, 2600, (x) => 0.3 * fall(seconds * 0.9)(x), seconds * 0.12, seconds * 0.85, 2);
  return t.room(seconds * 0.8, 0.5, 0.6).done(peak);
}

/** A shot from a rifle or a machine: the powder, the works of the gun, and the land around. */
function shot(seed: number, seconds: number, body: number, snap: number, works: number, peak: number): Float32Array {
  const r = rand(seed * 29);
  return new Track(seconds, seed)
    .crack(snap)
    .noise(420, glide(7800, 1300, 0.045), (t) => fall(0.05, 0.0003)(t) * 1.4)
    .tone(glide(body * 4, body * (0.92 + r() * 0.16), 0.03), fall(0.07, 0.0006), 0.45)
    .ring(body * 6.5, 3, 0.7)
    .drive(1.9)
    .metal(1900 + r() * 500, 0.03, works, 0.03 + r() * 0.012)
    .metal(2700 + r() * 500, 0.02, works * 0.6, 0.055 + r() * 0.012, 1)
    .room(seconds * 1.1, 0.3, 0.35)
    .done(peak);
}

/** A chime of notes one after the other, each `gap` seconds later. */
function chime(seed: number, notes: readonly number[], gap: number, long: number, peak: number, ratio = 2.01): Float32Array {
  const t = new Track(notes.length * gap + long, seed);
  notes.forEach((f, k) => t.bell(f, ratio, (s) => 1.4 * Math.exp(-9 * s), (s) => fall(long, 0.004)(s), k * gap));
  return t.done(peak);
}

const RECIPES = {
  // ---- guns
  rifle: one((s) => shot(s, 0.42, 115, 0.8, 0.12, 0.6), 6),
  carbine: one((s) => shot(s + 30, 0.3, 190, 0.25, 0.2, 0.42), 4),
  rotary: one((s) => shot(s + 60, 0.2, 135, 0.6, 0.22, 0.52), 6),
  // A rivet gun runs on air: the hammer, the steel it hits, and the hiss after it.
  rivet: one((s) =>
    new Track(0.4, s)
      .tone(glide(310, 85, 0.02), fall(0.05, 0.0005), 0.5)
      .noise(700, 5200, fall(0.03, 0.0004))
      .drive(1.8)
      .metal(980 + s * 60, 0.13, 0.4, 0.004)
      .noise(3200, 12_000, (t) => Math.min(1, t / 0.02) * Math.exp(-17 * t) * 0.4, 0.05, 0.3, 1)
      .room(0.3, 0.2)
      .done(0.55), 5),
  cannon: one((s) => boom(s, 1.25, 54, 4200, 0.88), 4),
  howitzer: one((s) => boom(s + 20, 1.9, 37, 2900, 0.97), 3),
  flakGun: one((s) => shot(s + 90, 0.5, 78, 0.7, 0.3, 0.66), 4),
  flakBurst: one((s) => new Track(0.9, s).crack(0.5).noise(220, glide(3600, 350, 0.2), fall(0.24, 0.001)).tone(glide(190, 58, 0.09), fall(0.2), 0.2).drive(1.6).room(0.9, 0.55, 0.6).done(0.5), 4),
  rail: one((s) =>
    new Track(1.8, s)
      .tone((t) => 180 + 5200 * t, (t) => (t < 0.09 ? (t / 0.09) * 0.4 : 0), 0.5, 0, 0.09)
      .crack(1, 0.09)
      .bell(glide(2900, 80, 0.45), 1.51, glide(7, 0.5, 0.6), fall(0.75), 0.09)
      .noise(1500, 13_000, fall(0.1, 0.0005), 0.09)
      .noise(50, glide(5200, 180, 0.4), fall(0.9), 0.09, 1.6, 2)
      .tone(glide(190, 36, 0.12), fall(0.7), 0.3, 0.09)
      .drive(1.9)
      .room(1.6, 0.5, 0.35)
      .done(0.95), 3),
  coil: one((s) => new Track(0.7, s).crack(0.45).tone((t) => 240 + 2600 * Math.min(1, t / 0.05), (t) => (t < 0.05 ? (t / 0.05) * 0.5 : 0.5 * Math.exp(-40 * (t - 0.05))), 0.3).bell(glide(2100, 230, 0.12), 0.5, glide(4, 0.6, 0.2), fall(0.24), 0.04).noise(2000, 10_000, fall(0.06), 0.045, 0.3).tone(glide(200, 52, 0.09), fall(0.22), 0.3, 0.045).drive(1.4).room(0.6, 0.3).done(0.64), 4),
  zap: one((s) => {
    const r = rand(s * 77);
    // It crackles: on and off at random.
    const gate = Array.from({ length: 80 }, () => (r() > 0.4 ? 0.3 + r() * 0.7 : 0.03));
    const on = (t: number): number => gate[Math.floor(t * 170) % 80]!;
    return new Track(0.5, s)
      .crack(0.7)
      .noise(1500, 12_000, (t) => fall(0.3, 0.0006)(t) * on(t))
      .tone(120 + s * 7, (t) => fall(0.32)(t) * 0.75 * on(t + 0.05), 1)
      .bell(glide(3900, 700, 0.07), 1.37, 3, (t) => fall(0.09, 0.0006)(t) * 0.7)
      .room(0.45, 0.28, 0.2)
      .done(0.56);
  }, 5),
  // The great coils: thunder close by.
  thunder: one((s) => {
    const r = rand(s * 91);
    const gate = Array.from({ length: 90 }, () => (r() > 0.35 ? 0.4 + r() * 0.6 : 0.05));
    const t = new Track(1.2, s).crack(1).noise(1100, glide(13_000, 3000, 0.4), (x) => fall(0.42, 0.0005)(x) * gate[Math.floor(x * 120) % 90]! * 1.2);
    for (let k = 0; k < 4; k++) t.crack(0.35 + r() * 0.4, 0.03 + r() * 0.22);
    return t
      .tone(100, (x) => fall(0.5)(x) * 0.5 * gate[Math.floor(x * 90) % 90]!, 1)
      .tone(glide(170, 48, 0.08), fall(0.35), 0.3)
      .noise(40, 420, (x) => Math.min(1, x / 0.05) * Math.exp(-4.5 * x) * 0.9, 0.04, 1.1, 2)
      .drive(1.6)
      .room(1.1, 0.45, 0.45)
      .done(0.72);
  }, 4),
  acidShot: one((s) => new Track(0.5, s).tone((t) => 150 + 1100 * t + 24 * Math.sin(t * 90), fall(0.13, 0.006), 0.15).noise(400, 3000, fall(0.1, 0.004)).tone(glide(230, 80, 0.05), fall(0.1), 0.3).specks(8, 500, 1500, fall(0.3), 0.03, 0.3).drive(1.3).room(0.35, 0.25).done(0.55), 4),
  acidSplash: one((s) =>
    new Track(1.5, s)
      .tone(glide(260, 90, 0.06), (t) => fall(0.14)(t) * 0.8, 0.2)
      .noise(350, glide(6000, 1500, 0.2), fall(0.2, 0.003))
      // It eats: a hiss that boils.
      .noise(2800, 12_000, (t) => fall(1.3, 0.05)(t) * (0.35 + 0.12 * Math.sin(t * 61) * Math.sin(t * 23)), 0, 1.5, 1)
      .specks(48, 420, 2100, fall(1.2), 0.03, 1.3)
      .room(0.5, 0.2)
      .done(0.52), 4),
  spray: one((s) => new Track(0.6, s).noise(900, glide(7000, 2500, 0.4), (t) => Math.min(1, t / 0.06) * Math.exp(-5 * t)).done(0.35), 2),
  pump: one((s) => new Track(0.6, s).noise(120, 1500, (t) => Math.min(1, t / 0.04) * Math.exp(-6 * t)).specks(14, 120, 420, fall(0.4), 0, 0.4).drive(1.4).done(0.45), 2),
  charge: one((s) => new Track(0.5, s).tone(1200, (t) => (t % 0.16 < 0.05 ? 0.7 : 0), 0.3).metal(1500, 0.05, 0.3).done(0.35)),
  punch: one((s) => new Track(0.6, s).tone(glide(170, 44, 0.07), fall(0.22, 0.001), 0.35).noise(120, 2200, fall(0.06, 0.0006)).drive(2).metal(240 + s * 35, 0.22, 0.22, 0.006).room(0.4, 0.25).done(0.8), 4),

  // ---- hits
  ping: one((s) => {
    const r = rand(s * 13);
    const f = 1300 + r() * 1700;
    const t = new Track(0.55, s).crack(0.8).metal(f, 0.16, 0.5).noise(2500, 11_000, (x) => fall(0.025, 0.0004)(x) * 0.9);
    // One in three flies off, whining.
    if (s % 3 === 0) t.tone((x) => 2900 - 2600 * x + 90 * Math.sin(x * 160), (x) => Math.min(1, x / 0.02) * Math.exp(-9 * x) * 0.35, 0.1, 0.015);
    return t.room(0.4, 0.22, 0.25).done(0.32);
  }, 6),
  // A shell against armour that holds.
  clang: one((s) => new Track(0.9, s).crack(0.4).tone(glide(230, 70, 0.06), (t) => fall(0.18)(t) * 0.7, 0.4).noise(260, 5500, fall(0.05, 0.0005)).drive(1.7).metal(290 + s * 55, 0.5, 0.55, 0.002).metal(780 + s * 90, 0.3, 0.45, 0.004, 1).room(0.7, 0.3).done(0.55), 4),
  thud: one((s) => new Track(0.55, s).tone(glide(120, 42, 0.06), fall(0.18, 0.001), 0.25).noise(90, 1300, fall(0.09, 0.001)).specks(7, 300, 1100, (t) => 0.3 * fall(0.35)(t), 0.05, 0.4).room(0.35, 0.2).done(0.42), 4),
  blast: one((s) => boom(s + 40, 1.8, 45, 3000, 0.84, 26), 5),
  bigBlast: one((s) => {
    const t = new Track(3.2, s + 60);
    t.crack(1)
      .noise(400, glide(9000, 900, 0.08), fall(0.12, 0.0005))
      .noise(25, glide(2800, 110, 1), (x) => fall(1.5, 0.003)(x) * (1.9 + 0.4 * Math.sin(x * 33)), 0, 3.2, 1)
      .noise(180, glide(2000, 330, 0.9), (x) => fall(1.2, 0.003)(x) * 2.2, 0, 3.2, 3)
      .tone(glide(190, 42, 0.16), (x) => fall(1.1, 0.003)(x) * 0.65, 0.55)
      .tone(glide(60, 26, 0.5), (x) => fall(1.6, 0.03)(x) * 0.4)
      .drive(2.3)
      // A second blow, as what was stored inside goes up.
      .noise(40, glide(1900, 200, 0.4), (x) => fall(0.7, 0.004)(x) * 0.7, 0.23 + s * 0.05, 1.6, 4)
      .specks(60, 260, 2400, (x) => 0.32 * fall(2.6)(x), 0.3, 2.9);
    for (let k = 0; k < 4; k++) t.metal(300 + k * 170 + s * 40, 0.3, 0.09, 0.7 + k * 0.37, k);
    return t.room(2.2, 0.5, 0.6).done(0.97);
  }, 3),
  collapse: one((s) =>
    new Track(3.6, s + 80)
      .noise(28, glide(1500, 220, 2.2), (t) => Math.min(1, t / 0.15) * Math.exp(-1.25 * t) * 1.8)
      .tone((t) => 40 + 6 * Math.sin(t * 13), (t) => Math.exp(-1.6 * t) * 0.8, 0.4)
      .specks(120, 180, 1500, (t) => 0.55 * Math.exp(-0.9 * t), 0.1, 3.3)
      .specks(24, 900, 3400, (t) => 0.4 * Math.exp(-0.9 * t), 0.2, 3, 3)
      .drive(1.5)
      .done(0.95), 2),
  earth: one((s) => new Track(1.4, s + 90).noise(35, glide(1100, 150, 0.7), (t) => fall(0.95, 0.03)(t) * 1.6).tone(glide(80, 38, 0.3), fall(0.7, 0.01), 0.2).specks(26, 200, 900, (t) => 0.4 * fall(1.1)(t), 0.1, 1.2).drive(1.5).done(0.75), 3),

  // ---- building and running a base
  clank: one((s) => {
    const r = rand(s * 19);
    return new Track(0.7, s).metal(520 + r() * 520, 0.34, 0.5).metal(1500 + r() * 900, 0.2, 0.34, 0.003, 1).noise(1800, 11_000, (t) => fall(0.02, 0.0004)(t) * 1.1).room(0.5, 0.25, 0.3).done(0.34);
  }, 6),
  weld: one((s) => {
    const r = rand(s * 23);
    const gate = Array.from({ length: 60 }, () => 0.35 + r() * 0.65);
    return new Track(0.7, s).noise(1800, 13_000, (t) => gate[Math.floor(t * 95) % 60]! * Math.min(1, t / 0.015) * Math.exp(-4 * t)).tone(100, (t) => 0.35 * Math.exp(-4 * t) * gate[Math.floor(t * 100) % 60]!, 1).specks(16, 1800, 5200, fall(0.6), 0.05, 0.6).done(0.24);
  }, 4),
  place: one((s) => {
    const t = new Track(1.3, s).tone(glide(105, 38, 0.1), fall(0.4, 0.001), 0.4).noise(70, 1700, fall(0.18, 0.001)).drive(1.8).metal(210, 0.5, 0.35, 0.012).metal(480, 0.25, 0.2, 0.02, 1);
    // Two bolts are driven home.
    for (const at of [0.34, 0.47]) t.metal(1250, 0.07, 0.3, at, 3).noise(900, 5000, (x) => fall(0.03, 0.0005)(x) * 0.35, at, 0.1, 5);
    return t.room(0.8, 0.3).done(0.8);
  }),
  sold: one((s) => {
    const t = new Track(1.2, s);
    for (let k = 0; k < 7; k++) t.metal(820 - k * 70, 0.12, 0.5, k * 0.075, k);
    return t.noise(80, 900, (x) => fall(0.5, 0.05)(x) * 0.9, 0.3).specks(20, 300, 1500, (x) => 0.4 * fall(1)(x), 0.35, 1).room(0.6, 0.25).done(0.5);
  }),
  // A lid pried off, and a glint.
  crate: one((s) => new Track(0.9, s).crack(0.35).noise(300, 2600, fall(0.07, 0.001)).tone(glide(260, 120, 0.05), fall(0.1), 0.3).specks(8, 400, 1400, fall(0.25), 0.02, 0.3).bell(880, 2.01, 1.2, (t) => (t < 0.12 ? 0 : fall(0.4)(t - 0.12) * 0.5)).room(0.4, 0.25).done(0.5)),
  whoosh: one((s) => new Track(1.6, s).noise(60, (t) => 300 + 3200 * Math.min(1, t * 1.6), (t) => Math.min(1, t / 0.25) * Math.exp(-2.2 * t) * 1.5).tone((t) => 60 + 70 * t, (t) => Math.min(1, t / 0.1) * Math.exp(-2.4 * t) * 0.6, 0.5).drive(1.5).done(0.85)),
  siren: one((s) => new Track(2.8, s).tone((t) => 520 + 210 * Math.sin(t * TAU * 0.72 - 1.4), (t) => Math.min(1, t / 0.15) * Math.min(1, (2.8 - t) / 0.4) * 0.6, 0.5).tone((t) => 524 + 212 * Math.sin(t * TAU * 0.72 - 1.4), (t) => Math.min(1, t / 0.15) * Math.min(1, (2.8 - t) / 0.4) * 0.3, 0.2).echo(0.21, 0.4).done(0.6)),
  quake: one((s) => {
    const t = new Track(3.8, s);
    // Pile after pile is driven in.
    for (let k = 0; k < 11; k++) t.tone(glide(120, 36, 0.09), (x) => fall(0.45)(x) * 0.9, 0.4, k * 0.09 + (k % 3) * 0.02, 0.6);
    return t.noise(25, glide(900, 180, 2), (x) => Math.min(1, x / 0.2) * Math.exp(-1.1 * x) * 1.5).specks(70, 200, 1100, (x) => 0.4 * Math.exp(-x), 0.3, 3.4).drive(1.6).done(1);
  }),
  falling: one((s) => new Track(0.75, s).tone((t) => 1500 - 1300 * t, (t) => Math.min(1, t / 0.4) * 0.6, 0.1).noise(300, 2500, (t) => Math.min(1, t / 0.6) * 0.5).done(0.5)),
  powerDown: one((s) => new Track(2.6, s).bell(glide(900, 32, 1.4), 0.5, glide(5, 1, 1), fall(2.1)).noise(800, 11000, fall(0.25, 0.001)).tone(glide(190, 28, 1.2), fall(1.9), 0.8).drive(1.4).echo(0.15, 0.3).done(0.9)),
  pulse: one((s) => new Track(0.9, s).bell(glide(1500, 70, 0.35), 1.5, glide(6, 0.5, 0.5), fall(0.6)).noise(1500, 9000, fall(0.12)).done(0.6), 2),

  // ---- the player's own hand
  tap: one((s) => new Track(0.09, s).tone(glide(1700, 600, 0.012), fall(0.028, 0.0006), 0.1).metal(2300, 0.03, 0.25).done(0.26)),
  select: one((s) => new Track(0.11, s).tone(glide(620, 930, 0.05), fall(0.07, 0.003)).tone(glide(1240, 1860, 0.05), (t) => fall(0.04)(t) * 0.3).done(0.3)),
  order: one((s) => new Track(0.2, s).tone(glide(620, 360, 0.04), fall(0.08, 0.002), 0.15).noise(1500, 6000, (t) => fall(0.01)(t) * 0.5).metal(1750, 0.06, 0.18, 0.045).done(0.33), 2),
  cancel: one((s) => new Track(0.18, s).tone(glide(310, 170, 0.08), fall(0.13, 0.003), 0.4).done(0.32)),
  group: one((s) => chime(s, [660, 990], 0.07, 0.2, 0.32)),
  ready: one((s) => chime(s, [523, 659, 784], 0.09, 0.45, 0.36)),
  alert: one((s) => chime(s, [880, 660, 880, 660], 0.13, 0.22, 0.42, 1.5)),
  won: one((s) => chime(s, [392, 523, 659, 784, 1046], 0.16, 1.4, 0.5)),
  defeat: one((s) => chime(s, [392, 349, 311, 233], 0.3, 1.6, 0.5, 1.5)),

  // ---- things that go on
  treads: loop(() => {
    const t = new Track(2.1, 7).noise(35, 480, (x) => 0.95 + 0.2 * Math.sin(x * TAU * 5)).tone(43, () => 0.6, 0.9).tone(86.2, (x) => 0.22 + 0.08 * Math.sin(x * TAU * 5), 0.7);
    // Link after link over the wheels.
    for (let k = 0; k < 20; k++) t.metal(760 + (k % 4) * 130, 0.05, 0.085, k * 0.105, k % 4).noise(300, 2400, (x) => fall(0.03, 0.001)(x) * 0.16, k * 0.105, 0.08, k % 5);
    return t.loop(0.5, 0.1);
  }),
  wheels: loop(() => new Track(2.1, 8).noise(60, 700, (x) => 0.6 + 0.15 * Math.sin(x * TAU * 1)).tone(74, () => 0.45, 0.8).tone(111, () => 0.2, 0.6).loop(0.42, 0.1)),
  steps: loop(() => {
    const t = new Track(2.1, 9);
    for (let k = 0; k < 4; k++) {
      const at = k * 0.5;
      // The foot comes down, the plates ring, and the leg is pumped up again.
      t.tone(glide(135, 40, 0.06), (x) => fall(0.19)(x) * 1.1, 0.35, at, 0.4)
        .noise(70, 1100, (x) => fall(0.09, 0.002)(x) * 0.8, at, 0.3, k % 2)
        .metal(210 + (k % 2) * 45, 0.14, 0.2, at + 0.015, k % 2)
        .noise(2600, 9000, (x) => Math.min(1, x / 0.05) * Math.exp(-16 * x) * 0.13, at + 0.16, 0.3, k % 2)
        .tone((x) => 190 + 520 * x, (x) => Math.max(0, Math.sin(Math.min(1, x / 0.26) * Math.PI)) * 0.075, 0.5, at + 0.18, 0.26);
    }
    return t.noise(60, 300, () => 0.18).loop(0.55, 0.1);
  }),
  rotors: loop(() => {
    const beat = (x: number): number => 0.22 + 0.78 * Math.max(0, Math.sin(x * TAU * 11)) ** 3;
    return new Track(2.1, 10).noise(45, 1100, (x) => beat(x) * 1.2).tone(66, (x) => beat(x) * 0.55, 0.6).tone(660, () => 0.035, 0.7).noise(2500, 7000, (x) => beat(x + 0.02) * 0.16, 0, 2.1, 1).loop(0.45, 0.1);
  }),
  fire: loop(() => new Track(3.2, 11).noise(60, 700, (x) => 0.55 + 0.25 * Math.sin(x * 9) * Math.sin(x * 3.1)).noise(900, 5000, (x) => 0.12 + 0.06 * Math.sin(x * 7.3), 0, 3.2, 1).specks(130, 900, 5600, () => 0.7, 0, 3.1).specks(16, 250, 700, () => 0.6, 0, 3, 2).loop(0.42, 0.2)),
  hum: loop(() => new Track(2.2, 12).tone(100, () => 0.5, 0.5).tone(150, () => 0.18, 0.7).noise(60, 260, () => 0.3).loop(0.3, 0.2)),
  wind: loop(() => new Track(7, 13).noise(120, (x) => 520 + 260 * Math.sin((x * TAU) / 6), (x) => 0.55 + 0.35 * Math.sin((x * TAU) / 3 + 1)).loop(0.4, 1)),
  water: loop(() => new Track(6, 14).noise(180, (x) => 900 + 500 * Math.sin((x * TAU) / 2.5), (x) => 0.45 + 0.35 * Math.sin((x * TAU) / 2.5)).specks(26, 500, 1500, () => 0.18, 0, 5.8).loop(0.35, 1)),
  bird: one((s) => {
    const r = rand(s * 131);
    const t = new Track(1.1, s);
    const n = 2 + Math.floor(r() * 4);
    const base = 2300 + r() * 1700;
    for (let k = 0; k < n; k++) {
      const [from, to] = [base * (0.85 + r() * 0.4), base * (0.8 + r() * 0.5)];
      t.tone((x) => from + (to - from) * Math.min(1, x / 0.1) + 120 * Math.sin(x * 190), (x) => Math.min(1, x / 0.012) * Math.exp(-26 * x), 0, k * (0.13 + r() * 0.05), 0.16);
    }
    return t.echo(0.12, 0.25, 2).done(0.22);
  }, 6),
  gull: one((s) => {
    const t = new Track(1.6, s);
    for (let k = 0; k < 3; k++) t.bell((x) => 1150 + s * 90 + 420 * Math.sin(Math.min(1, x / 0.3) * Math.PI), 2, 1.1, (x) => Math.min(1, x / 0.04) * Math.max(0, 1 - x / 0.33) * 0.8, k * 0.42);
    return t.echo(0.16, 0.3, 2).done(0.2);
  }, 3),
  gas: loop(() => new Track(2.4, 15).noise(1800, 7000, (x) => 0.5 + 0.1 * Math.sin((x * TAU) / 1.1)).loop(0.25, 0.2)),
} satisfies Record<string, Recipe>;

/** The instruments of the music (music.ts). Those with a pitch sound at `NOTE` when played as they are. */
export const NOTE = 220;
const INSTRUMENTS = {
  kick: one(() => new Track(0.5, 1).tone(glide(170, 43, 0.07), fall(0.3, 0.001), 0.2).noise(1500, 6000, (t) => fall(0.008, 0.0003)(t) * 0.5).drive(1.4).done(0.9)),
  snare: one(() => new Track(0.4, 2).noise(700, 8500, fall(0.16, 0.0005)).tone(glide(260, 175, 0.03), (t) => fall(0.1)(t) * 0.8, 0.1).done(0.7)),
  hat: one((s) => new Track(0.12, s + 3).noise(6500, 15000, fall(0.045, 0.0004)).done(0.35), 3),
  tom: one(() => new Track(0.7, 4).tone(glide(165, 82, 0.1), fall(0.4, 0.002), 0.15).noise(200, 1200, (t) => fall(0.04)(t) * 0.5).done(0.8)),
  anvil: one(() => new Track(0.9, 5).bell(740, 2.76, 2.4, fall(0.5, 0.0005)).bell(1790, 1.7, 1.2, (t) => fall(0.25)(t) * 0.5).noise(2500, 9000, (t) => fall(0.02, 0.0004)(t) * 0.6).done(0.45)),
  shaker: one(() => new Track(0.16, 6).noise(4500, 11000, (t) => Math.min(1, t / 0.04) * Math.exp(-28 * t)).done(0.3)),
  bass: one(() => new Track(1.4, 7).tone(NOTE / 4, (t) => fall(1.1, 0.006)(t), 0.55).tone(NOTE / 2, (t) => fall(0.4, 0.004)(t) * 0.35, 0.3).done(0.7)),
  pluck: one(() => new Track(1.2, 8).bell(NOTE * 2, 2.005, (t) => 2.2 * Math.exp(-8 * t), fall(0.75, 0.003)).done(0.5)),
  brass: one(() => {
    const t = new Track(2.2, 9);
    // It opens up as it is blown.
    for (const [k, off] of [[1, 1], [1.004, 0.8], [2, 0.42], [3, 0.24], [4, 0.13], [5, 0.07]] as const) t.tone(NOTE * k, (x) => off * Math.min(1, x / (0.05 + k * 0.03)) * Math.exp(-1.1 * x), 0.12);
    return t.done(0.6);
  }),
  pad: one(() => {
    const t = new Track(5, 10);
    for (const [k, off] of [[0.997, 1], [1.003, 1], [0.5, 0.6], [2.004, 0.3], [1.5, 0.12], [3.01, 0.1]] as const) t.tone(NOTE * k, (x) => off * Math.min(1, x / 0.9) * Math.min(1, (5 - x) / 1.6), 0.1);
    return t.done(0.5);
  }),
  buzz: one(() => new Track(0.7, 11).tone(NOTE, (t) => fall(0.42, 0.003)(t), 1).tone(NOTE * 1.006, (t) => fall(0.42, 0.003)(t) * 0.7, 1).done(0.4)),
  drip: one(() => new Track(0.7, 12).tone((t) => NOTE * 2 * (1 + 0.5 * Math.exp(-60 * t)), fall(0.35, 0.002), 0.05).tone(NOTE * 5.4, (t) => fall(0.06)(t) * 0.3).done(0.5)),
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export type Instrument = keyof typeof INSTRUMENTS;
export const SOUNDS: Record<SoundName, Recipe> = RECIPES;
export const BAND: Record<Instrument, Recipe> = INSTRUMENTS;

/** Everything there is to cook, what is needed first at the front. */
export function menu(): { name: string; take: number; make: () => Float32Array }[] {
  const all = [...Object.entries(RECIPES as Record<string, Recipe>), ...Object.entries(INSTRUMENTS as Record<string, Recipe>)];
  const first = ['tap', 'select', 'order', 'cancel', 'group', ...Object.keys(INSTRUMENTS)];
  const rank = (name: string): number => (first.includes(name) ? first.indexOf(name) : 999);
  return all
    .flatMap(([name, r]) => Array.from({ length: r.takes }, (_, take) => ({ name, take, make: () => r.make(take) })))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.take - b.take);
}
