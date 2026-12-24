/**
 * The speakers: takes the sounds of synth.ts, the music and the voice lines and plays them.
 * iPadOS allows sound only after a tap, so nothing starts before `unlock()`.
 */
import { Limits } from './limits';
import { type Ear, placeSound } from './battle';
import { BARS, Mind, SONGS, barNotes, sixteenth } from './music';
import type { Cooked } from './synth.worker';
import { type Instrument, RATE, type SoundName } from './synth';
import { FILES, type Line } from './voices';

export type Loop = 'treads' | 'wheels' | 'steps' | 'rotors' | 'fire' | 'hum' | 'gas' | 'wind' | 'water';
/** How much of each loop is heard, and from which side. */
export type Surround = Partial<Record<Loop, { loud: number; side: number }>>;
/** Volume settings: 0 off, 1 low, 2 medium, 3 full. */
export interface Volumes {
  music: number;
  effects: number;
  voices: number;
}
const VOLUME = [0, 0.3, 0.6, 1] as const;
const BUS = { music: 0.55, effects: 0.8, voices: 0.95 } as const;
/** Music and effects step back while somebody speaks. */
const DUCKED = 0.45;
/** How far ahead notes are handed to the speakers, in seconds, and how often. */
const AHEAD = 0.5;
const PUMP_MS = 150;
/** After a whole song in peace the music pauses for a while. */
const PAUSE = 35;

type Bus = keyof Volumes;

export class Sound {
  private ctx: AudioContext | null = null;
  private bus!: Record<Bus, GainNode>;
  private duck!: GainNode;
  private readonly bank = new Map<string, AudioBuffer[]>();
  private readonly limits = new Limits();
  private readonly loops = new Map<Loop, { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; silentSince: number }>();
  private readonly clips = new Map<string, Promise<ArrayBuffer | null>>();
  private voice: AudioBufferSourceNode | null = null;
  private volumes: Volumes = { music: 2, effects: 2, voices: 2 };
  private song = 0;
  private bar = 0;
  private nextBar = -1;
  private hidden = false;
  readonly mind = new Mind();
  ear: Ear = { x: 0, z: 0, far: 40 };

  /** Whether sound can be heard at all. */
  get awake(): boolean {
    return this.ctx?.state === 'running';
  }

  /** What is going on, for tests. */
  get state(): { awake: boolean; cooked: number; bar: number; mood: number; loops: Loop[] } {
    return { awake: this.awake, cooked: this.bank.size, bar: this.bar, mood: this.mind.mood, loops: [...this.loops.keys()] };
  }

  /** Call from a touch or click handler. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume().catch(() => {});
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    // Follow silent mode, and leave the player's own music playing.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    let ctx: AudioContext;
    try {
      ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const last = ctx.createDynamicsCompressor();
    last.threshold.value = -14;
    last.ratio.value = 6;
    last.attack.value = 0.004;
    last.release.value = 0.2;
    last.connect(ctx.destination);
    this.duck = ctx.createGain();
    this.duck.connect(last);
    const make = (to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.connect(to);
      return g;
    };
    this.bus = { music: make(this.duck), effects: make(this.duck), voices: make(last) };
    // The music stands in a hall of its own.
    const hall = ctx.createDelay(1);
    hall.delayTime.value = 0.31;
    const again = ctx.createGain();
    again.gain.value = 0.28;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1800;
    this.bus.music.connect(hall).connect(soft).connect(again).connect(hall);
    again.connect(this.duck);
    this.setVolumes(this.volumes);
    this.cook();
    setInterval(() => this.pump(), PUMP_MS);
  }

  setVolumes(v: Volumes): void {
    this.volumes = { ...v };
    if (!this.ctx) return;
    for (const b of ['music', 'effects', 'voices'] as const) this.bus[b].gain.setTargetAtTime((VOLUME[v[b]] ?? 0) * BUS[b], this.ctx.currentTime, 0.05);
    if (v.voices === 0) this.hush();
  }

  /** The app went to the background, or came back. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) void this.ctx?.suspend().catch(() => {});
    else this.unlockAgain();
  }

  private unlockAgain(): void {
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  /** The player's own sounds: taps, orders, news. */
  play(name: SoundName, loud = 1): void {
    this.start(name, loud, 0, 0);
  }

  /** A sound on the map, at (x, z) in tiles, `delay` ms from now. Louder than 1 (a Capstone strike) is heard everywhere. */
  playAt(name: SoundName, x: number, z: number, loud: number, delay = 0): void {
    if (!this.awake || this.volumes.effects === 0) return;
    const at = placeSound(this.ear, x, z);
    const heard = Math.max(at.loud, loud > 1 ? 0.4 : 0) * Math.min(1, loud);
    if (heard > 0.02) this.start(name, heard, at.side, delay / 1000, at.loud);
  }

  /** `near`: 1 right here, 0 as far as anything is heard. The air takes the high tones out of what is far away. */
  private start(name: SoundName, loud: number, side: number, delay: number, near = 1): void {
    const ctx = this.ctx;
    const takes = this.bank.get(name);
    if (!ctx || !takes || !this.awake || this.volumes.effects === 0) return;
    const now = ctx.currentTime;
    const at = now + delay;
    const buffer = takes[Math.floor(Math.random() * takes.length)]!;
    if (!this.limits.admit(name, loud, at, buffer.duration, now)) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    // Never twice quite the same.
    if (takes.length > 1) source.playbackRate.value = 0.92 + Math.random() * 0.16;
    const gain = ctx.createGain();
    gain.gain.value = loud;
    source.connect(gain);
    let out: AudioNode = gain;
    if (near < 0.55) {
      const air = ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.Q.value = 0.4;
      air.frequency.value = 900 + 14_000 * near;
      out = out.connect(air);
    }
    if (side !== 0) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      out = out.connect(pan);
    }
    out.connect(this.bus.effects);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      out.disconnect();
    };
    source.start(at);
  }

  /** Sets what goes on around the view: engines, fires, wind. What is left out fades away. */
  surround(now: Surround): void {
    const ctx = this.ctx;
    if (!ctx || !this.awake) return;
    const names = new Set([...this.loops.keys(), ...(Object.keys(now) as Loop[])]);
    for (const name of names) {
      const want = now[name];
      const loud = this.volumes.effects === 0 ? 0 : (want?.loud ?? 0);
      let l = this.loops.get(name);
      if (!l) {
        const buffer = this.bank.get(name)?.[0];
        if (!buffer || loud < 0.01) continue;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const pan = ctx.createStereoPanner();
        source.connect(gain).connect(pan).connect(this.bus.effects);
        source.start(0, Math.random() * buffer.duration);
        l = { source, gain, pan, silentSince: -1 };
        this.loops.set(name, l);
      }
      l.gain.gain.setTargetAtTime(loud, ctx.currentTime, 0.25);
      if (want) l.pan.pan.setTargetAtTime(want.side, ctx.currentTime, 0.25);
      if (loud >= 0.01) l.silentSince = -1;
      else if (l.silentSince < 0) l.silentSince = ctx.currentTime;
      else if (ctx.currentTime - l.silentSince > 2) {
        l.source.stop();
        l.pan.disconnect();
        this.loops.delete(name);
      }
    }
  }

  // ---- voices

  /** Says a line, cutting off the one before. Gives back about how many seconds it takes, also when it cannot be heard. */
  say(line: Line): number {
    const long = 0.5 + line.text.length * 0.062;
    if (this.volumes.voices > 0 && this.awake) void this.speak(line);
    return long;
  }

  private async speak(line: Line): Promise<void> {
    const ctx = this.ctx!;
    this.hush();
    const file = await this.clip(line.id);
    if (!file) return;
    let buffer: AudioBuffer;
    try {
      // Decoding empties what it is given.
      buffer = await ctx.decodeAudioData(file.slice(0));
    } catch {
      return;
    }
    this.hush();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.bus.voices);
    source.onended = () => {
      source.disconnect();
      if (this.voice !== source) return;
      this.voice = null;
      this.duck.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
    };
    this.voice = source;
    this.duck.gain.setTargetAtTime(DUCKED, ctx.currentTime, 0.05);
    source.start();
  }

  private hush(): void {
    this.voice?.stop();
    this.voice = null;
    if (this.ctx) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.25);
  }

  private clip(id: string): Promise<ArrayBuffer | null> {
    let c = this.clips.get(id);
    if (!c) {
      const url = FILES.get(id);
      c = url
        ? fetch(url)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .catch(() => null)
        : Promise.resolve(null);
      this.clips.set(id, c);
    }
    return c;
  }

  // ---- music

  /** Plays a faction's music from the start. */
  setSong(faction: number): void {
    this.song = SONGS[faction] ? faction : 0;
    this.bar = 0;
    this.mind.calm();
  }

  private pump(): void {
    const ctx = this.ctx;
    if (!ctx || !this.awake || this.volumes.music === 0 || !this.bank.has('drip')) {
      this.nextBar = -1;
      return;
    }
    const now = ctx.currentTime;
    if (this.nextBar < now - 0.05) this.nextBar = this.nextBar < 0 ? now + 0.2 : now + 0.05;
    const song = SONGS[this.song]!;
    // A pause between two rounds ends when a fight starts.
    if (this.mind.mood > 0 && this.nextBar > now + 4) this.nextBar = now + 0.3;
    if (this.nextBar > now + AHEAD) return;
    const step = sixteenth(song);
    for (const n of barNotes(song, this.bar, this.mind.mood)) this.note(n.what, n.up, this.nextBar + n.at * step, n.long * step, n.loud);
    this.nextBar += 16 * step;
    this.bar++;
    if (this.bar % BARS === 0 && this.mind.mood === 0) this.nextBar += PAUSE;
  }

  private note(what: Instrument, up: number, at: number, long: number, loud: number): void {
    const ctx = this.ctx!;
    const takes = this.bank.get(what)!;
    const source = ctx.createBufferSource();
    source.buffer = takes[Math.floor(Math.random() * takes.length)]!;
    source.playbackRate.value = 2 ** (up / 12);
    const gain = ctx.createGain();
    gain.gain.value = loud;
    if (long > 0) {
      gain.gain.setValueAtTime(loud, at + long);
      gain.gain.setTargetAtTime(0, at + long, 0.09);
    }
    source.connect(gain).connect(this.bus.music);
    source.onended = () => gain.disconnect();
    source.start(at);
    if (long > 0) source.stop(at + long + 0.6);
  }

  // ---- the kitchen

  private cook(): void {
    const ctx = this.ctx!;
    const worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Cooked | 'done'>) => {
      if (e.data === 'done') {
        worker.terminate();
        return;
      }
      const { name, data } = e.data;
      const buffer = ctx.createBuffer(1, data.length, RATE);
      buffer.copyToChannel(data, 0);
      const takes = this.bank.get(name);
      if (takes) takes.push(buffer);
      else this.bank.set(name, [buffer]);
    };
  }
}

