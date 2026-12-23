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

function boom(seed: number, seconds: number, low: number, bright: number, peak: number): Float32Array {
  const r = rand(seed * 101);
  const f = low * (0.9 + r() * 0.25);
  return new Track(seconds, seed)
    .noise(900, 9000, (t) => fall(0.035, 0.0005)(t) * 1.1)
    .noise(30, glide(bright, 160, seconds * 0.45), (t) => fall(seconds * 0.6)(t) * 1.7, 0, seconds, 1)
    .tone(glide(f * 3, f, 0.12), fall(seconds * 0.55, 0.003), 0.25)
    .drive(1.8)
    .echo(0.11 + r() * 0.05, 0.32, 2)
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
  rifle: one((s) => new Track(0.24, s).noise(700, glide(8500, 1800, 0.05), fall(0.055, 0.0005)).tone(glide(420, 95, 0.05), fall(0.06), 0.4).drive(1.6).echo(0.05, 0.3, 2).done(0.55), 4),
  rotary: one((s) => new Track(0.13, s).noise(500, 6500, fall(0.04, 0.0005)).tone(glide(330, 120, 0.03), fall(0.045), 0.6).drive(2).done(0.5), 4),
  cannon: one((s) => boom(s, 0.95, 52, 3800, 0.85), 4),
  howitzer: one((s) => boom(s + 20, 1.5, 38, 2600, 0.95), 3),
  flakGun: one((s) => new Track(0.4, s).noise(300, glide(5000, 600, 0.12), fall(0.12)).tone(glide(260, 70, 0.08), fall(0.14), 0.4).drive(1.8).done(0.6), 3),
  flakBurst: one((s) => new Track(0.6, s).noise(250, glide(3200, 400, 0.25), fall(0.24)).tone(glide(170, 60, 0.1), fall(0.18), 0.2).echo(0.09, 0.35, 2).done(0.5), 3),
  rail: one((s) =>
    new Track(1.3, s)
      .bell(glide(2600, 90, 0.5), 1.51, glide(7, 0.5, 0.6), fall(0.7))
      .noise(1500, 12000, fall(0.08, 0.0005))
      .noise(60, glide(5000, 200, 0.4), fall(0.8), 0, 1.3, 2)
      .drive(1.7)
      .echo(0.13, 0.35)
      .done(0.9), 2),
  coil: one((s) => new Track(0.42, s).bell(glide(1900, 260, 0.14), 0.5, glide(4, 0.6, 0.2), fall(0.2)).noise(2000, 9000, fall(0.05)).tone(glide(180, 60, 0.1), fall(0.16), 0.2).done(0.6), 3),
  zap: one((s) => {
    const r = rand(s * 77);
    // It crackles: on and off at random.
    const gate = Array.from({ length: 60 }, () => (r() > 0.42 ? 0.35 + r() * 0.65 : 0.05));
    return new Track(0.42, s)
      .noise(1200, 11000, (t) => fall(0.32, 0.001)(t) * gate[Math.floor(t * 140) % 60]!)
      .tone(120 + s * 7, (t) => fall(0.3)(t) * 0.7 * gate[Math.floor(t * 140) % 60]!, 1)
      .bell(glide(3400, 900, 0.1), 1.37, 3, (t) => fall(0.08)(t) * 0.6)
      .done(0.55);
  }, 4),
  acidShot: one((s) => new Track(0.35, s).tone((t) => 190 + 900 * t + 20 * Math.sin(t * 90), fall(0.14, 0.01), 0.1).noise(500, 2600, fall(0.12, 0.01)).done(0.5), 3),
  acidSplash: one((s) =>
    new Track(1.1, s)
      .noise(400, glide(5000, 1600, 0.2), fall(0.16, 0.004))
      .noise(3000, 11000, (t) => fall(0.95, 0.05)(t) * 0.4, 0, 1.1, 1)
      .specks(26, 500, 1900, fall(0.9), 0.03, 0.95)
      .done(0.5), 3),
  spray: one((s) => new Track(0.6, s).noise(900, glide(7000, 2500, 0.4), (t) => Math.min(1, t / 0.06) * Math.exp(-5 * t)).done(0.35), 2),
  pump: one((s) => new Track(0.6, s).noise(120, 1500, (t) => Math.min(1, t / 0.04) * Math.exp(-6 * t)).specks(14, 120, 420, fall(0.4), 0, 0.4).drive(1.4).done(0.45), 2),
  charge: one((s) => new Track(0.5, s).tone(1200, (t) => (t % 0.16 < 0.05 ? 0.7 : 0), 0.3).done(0.35)),
  punch: one((s) => new Track(0.4, s).tone(glide(150, 48, 0.08), fall(0.2), 0.3).noise(150, 1800, fall(0.07)).drive(1.7).done(0.75), 3),

  // ---- hits
  ping: one((s) => {
    const r = rand(s * 13);
    const f = 1400 + r() * 1600;
    return new Track(0.3, s).bell(f, 1.41 + r() * 0.5, 2.5, fall(0.12, 0.0005)).noise(2500, 11000, (t) => fall(0.025, 0.0004)(t) * 1.2).done(0.3);
  }, 5),
  thud: one((s) => new Track(0.45, s).tone(glide(110, 45, 0.07), fall(0.18), 0.2).noise(100, 900, fall(0.1)).done(0.4), 3),
  blast: one((s) => boom(s + 40, 1.3, 46, 2600, 0.8), 4),
  bigBlast: one((s) => {
    const t = new Track(2.6, s + 60);
    t.noise(700, 9000, fall(0.05, 0.0005))
      .noise(25, glide(2400, 120, 1.1), (x) => fall(1.5)(x) * 1.9, 0, 2.6, 1)
      .tone(glide(130, 34, 0.18), fall(1.1, 0.004), 0.3)
      .drive(2.1)
      .specks(34, 300, 1700, (x) => 0.35 * fall(2.2)(x), 0.25, 2.3)
      .echo(0.17, 0.35, 2);
    return t.done(0.95);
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
    const f = 420 + r() * 700;
    return new Track(0.55, s).bell(f, 2.76, 2.2, fall(0.3, 0.0005)).bell(f * 2.42, 1.7, 1, (t) => fall(0.16)(t) * 0.5).noise(1200, 8000, (t) => fall(0.02, 0.0004)(t) * 0.8).done(0.32);
  }, 5),
  weld: one((s) => new Track(0.5, s).noise(2200, 12000, (t) => (0.5 + 0.5 * Math.sin(t * 750)) * Math.min(1, t / 0.02) * Math.exp(-5 * t)).tone(100, (t) => 0.25 * Math.exp(-5 * t), 1).done(0.22), 3),
  place: one((s) => new Track(0.8, s).tone(glide(95, 42, 0.1), fall(0.35), 0.35).noise(80, 1300, fall(0.2)).bell(310, 2.76, 1.8, (t) => fall(0.35)(t) * 0.35, 0.02).drive(1.5).done(0.75)),
  sold: one((s) => {
    const t = new Track(0.95, s);
    for (let k = 0; k < 6; k++) t.bell(620 - k * 60, 2.76, 1.6, (x) => fall(0.12, 0.0005)(x) * 0.7, k * 0.08);
    return t.noise(80, 700, (x) => fall(0.5, 0.05)(x) * 0.8, 0.3).done(0.5);
  }),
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
  tap: one((s) => new Track(0.06, s).tone(glide(1500, 700, 0.02), fall(0.03, 0.001)).done(0.25)),
  select: one((s) => new Track(0.11, s).tone(glide(620, 930, 0.05), fall(0.07, 0.003)).tone(glide(1240, 1860, 0.05), (t) => fall(0.04)(t) * 0.3).done(0.3)),
  order: one((s) => new Track(0.14, s).tone(glide(560, 380, 0.05), fall(0.09, 0.003), 0.1).noise(1500, 5000, (t) => fall(0.012)(t) * 0.4).done(0.32)),
  cancel: one((s) => new Track(0.18, s).tone(glide(310, 170, 0.08), fall(0.13, 0.003), 0.4).done(0.32)),
  group: one((s) => chime(s, [660, 990], 0.07, 0.2, 0.32)),
  ready: one((s) => chime(s, [523, 659, 784], 0.09, 0.45, 0.36)),
  alert: one((s) => chime(s, [880, 660, 880, 660], 0.13, 0.22, 0.42, 1.5)),
  won: one((s) => chime(s, [392, 523, 659, 784, 1046], 0.16, 1.4, 0.5)),
  defeat: one((s) => chime(s, [392, 349, 311, 233], 0.3, 1.6, 0.5, 1.5)),

  // ---- things that go on
  treads: loop(() => {
    const t = new Track(2.1, 7).noise(40, 620, () => 1.1).tone(46, () => 0.55, 0.9);
    for (let k = 0; k < 14; k++) t.bell(900 + (k % 3) * 160, 1.9, 2, (x) => fall(0.05, 0.001)(x) * 0.09, k * 0.15);
    return t.loop(0.5, 0.1);
  }),
  wheels: loop(() => new Track(2.1, 8).noise(60, 700, (x) => 0.6 + 0.15 * Math.sin(x * TAU * 1)).tone(74, () => 0.45, 0.8).tone(111, () => 0.2, 0.6).loop(0.42, 0.1)),
  steps: loop(() => {
    const t = new Track(2.1, 9);
    for (let k = 0; k < 4; k++) t.tone(glide(120, 46, 0.06), (x) => fall(0.17)(x) * 0.9, 0.3, k * 0.5, 0.4).bell(260 + (k % 2) * 50, 2.76, 1.4, (x) => fall(0.09, 0.002)(x) * 0.22, k * 0.5 + 0.02);
    return t.noise(60, 300, () => 0.18).loop(0.55, 0.1);
  }),
  rotors: loop(() => {
    const beat = (x: number): number => 0.25 + 0.75 * Math.max(0, Math.sin(x * TAU * 11)) ** 3;
    return new Track(2.1, 10).noise(50, 900, (x) => beat(x) * 1.2).tone(66, (x) => beat(x) * 0.5, 0.6).loop(0.45, 0.1);
  }),
  fire: loop(() => new Track(3.2, 11).noise(80, 900, (x) => 0.45 + 0.2 * Math.sin(x * 9) * Math.sin(x * 3.1)).specks(90, 900, 5200, () => 0.75, 0, 3.1).loop(0.4, 0.2)),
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
