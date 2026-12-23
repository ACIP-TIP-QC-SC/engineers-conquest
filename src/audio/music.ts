/**
 * The game's own music, written here as notes and played by the instruments of synth.ts.
 * Each faction has its tune. It has three moods: calm, watchful and battle, and moves
 * between them at the start of a bar.
 */
import type { Instrument } from './synth';

/** 0 calm, 1 watchful, 2 battle. */
export type Mood = 0 | 1 | 2;

export interface Note {
  what: Instrument;
  /** Semitones above the instrument's own pitch. */
  up: number;
  /** When, in sixteenths from the start of the bar. */
  at: number;
  /** How long, in sixteenths; 0 lets it ring out. */
  long: number;
  loud: number;
}

interface Part {
  /** The chord of each of the four bars, as a step of the scale (1 to 7). */
  chords: readonly number[];
  /** Eighths: a step of the scale (' an octave up, , an octave down), - to hold, . to rest. */
  tune: string;
}

export interface Song {
  /** Beats a minute. */
  pace: number;
  /** The key: semitones from A. */
  key: number;
  scale: readonly number[];
  lead: Instrument;
  sparkle: Instrument;
  /** Struck on the off-beats of a battle. */
  metal: Instrument;
  /** Sixteenths of the bass drum in a battle. */
  drum: readonly number[];
  parts: readonly Part[];
  /** Which part comes when. */
  form: readonly number[];
}

/** One for each faction, in the order of FACTIONS. */
export const SONGS: readonly Song[] = [
  // Civil: broad and steady, like something that will stand for a long time.
  {
    pace: 92,
    key: 5,
    scale: [0, 2, 4, 5, 7, 9, 10],
    lead: 'brass',
    sparkle: 'pluck',
    metal: 'anvil',
    drum: [0, 6, 8, 14],
    parts: [
      { chords: [1, 7, 4, 1], tune: "1 - 3 - 5 - 4 3 | 2 - - - . . 7, - | 1 - 4 - 6 - 5 4 | 5 - - - - - . ." },
      { chords: [6, 4, 1, 5], tune: "6 - 6 5 3 - 1 - | 4 - 4 5 6 - - - | 5 - 3 - 1 - 2 3 | 2 - - - - - . ." },
      { chords: [4, 1, 7, 5], tune: "1' - 7 - 6 - 4 - | 5 - - 3 1 - - - | 2 - 4 - 7 - 6 4 | 5 - - - . . . ." },
    ],
    form: [0, 0, 1, 2, 0, 1, 1, 2],
  },
  // Mechanical: a machine that runs, with a hammer in it.
  {
    pace: 106,
    key: -5,
    scale: [0, 2, 3, 5, 7, 9, 10],
    lead: 'buzz',
    sparkle: 'pluck',
    metal: 'anvil',
    drum: [0, 3, 6, 8, 11, 14],
    parts: [
      { chords: [1, 1, 4, 1], tune: "1' . 1' 3' . 4' 3' . | 1' . 1' 7 . 1' - - | 4' . 4' 6' . 5' 4' . | 3' - 2' - 1' - - -" },
      { chords: [6, 7, 1, 1], tune: "6 - 5 - 3 - 5 - | 7 - 6 - 5 - 2 - | 3' . 3' 4' 5' - 4' 3' | 1' - - - - - . ." },
      { chords: [4, 3, 7, 5], tune: "4' - - 3' 4' - 6' - | 5' - 3' - 1' - . . | 2' - 7 2' 4' - 2' - | 5 . 5 . 7 - - ." },
    ],
    form: [0, 1, 0, 2, 0, 1, 2, 1],
  },
  // Electrical: quick and bright, always counting.
  {
    pace: 116,
    key: -3,
    scale: [0, 2, 3, 5, 7, 8, 10],
    lead: 'pluck',
    sparkle: 'pluck',
    metal: 'hat',
    drum: [0, 4, 8, 12, 15],
    parts: [
      { chords: [1, 6, 3, 7], tune: "5 - 3 5 1' - 7 5 | 6 - 3 6 1' - - - | 5 - 3 - 7 - 5 3 | 2 - 4 - 7 - - -" },
      { chords: [4, 1, 6, 7], tune: "4 - 6 1' 4' - 3' 1' | 3' - 1' 5 3 - - - | 6 - 1' 3' 6' - 5' 3' | 2' - - 7 5 - 4 2" },
      { chords: [6, 7, 1, 1], tune: "3' - - 1' 6 - 1' - | 4' - - 2' 7 - 2' - | 5' - 3' - 1' - 3' - | 1' - - - . . . ." },
    ],
    form: [0, 0, 1, 2, 1, 0, 2, 2],
  },
  // Chemical: slow and uneasy, with something dripping.
  {
    pace: 82,
    key: 3,
    scale: [0, 1, 3, 5, 7, 8, 10],
    lead: 'brass',
    sparkle: 'drip',
    metal: 'tom',
    drum: [0, 7, 10],
    parts: [
      { chords: [1, 2, 1, 7], tune: "1 - - 2 1 - . . | 4 - 3 - 2 - - - | 1 - 5 - 4 3 2 - | 7, - - - . . . ." },
      { chords: [4, 2, 6, 1], tune: "4 - - 5 6 - 4 - | 2 - - - 4 - 2 - | 3 - 6 - 5 - 3 - | 1 - - - - - . ." },
      { chords: [6, 7, 2, 1], tune: "6 - 5 - 3 - - - | 7 - 5 - 4 - 2 - | 2 - 4 - 6 - 5 4 | 5 - - - 1 - . ." },
    ],
    form: [0, 1, 0, 2, 1, 0, 2, 1],
  },
];

/** Bars in a song before it comes round again. */
export const BARS = 32;

/** Semitones of a step of the scale; steps go on above 7 and below 1. */
export function pitch(song: Song, step: number): number {
  const s = step - 1;
  return song.key + song.scale[((s % 7) + 7) % 7]! + 12 * Math.floor(s / 7);
}

/** The tune of one bar as [eighth, eighths long, step]. */
export function tuneOf(part: Part, bar: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  part.tune
    .split('|')
    [bar]!.trim()
    .split(/\s+/)
    .forEach((sign, k) => {
      if (sign === '.') return;
      const held = out[out.length - 1];
      if (sign === '-') {
        if (held) held[1] = k - held[0] + 1;
        return;
      }
      out.push([k, 1, Number(sign[0]) + (sign[1] === "'" ? 7 : sign[1] === ',' ? -7 : 0)]);
    });
  return out;
}

/** Brings a chord's note near the middle, so that chords glide instead of jumping. */
const near = (up: number, middle: number): number => up + 12 * Math.round((middle - up) / 12);

/** Everything that is played in one bar. */
export function barNotes(song: Song, bar: number, mood: Mood): Note[] {
  const n = ((bar % BARS) + BARS) % BARS;
  const section = Math.floor(n / 4);
  const part = song.parts[song.form[section]!]!;
  const inPart = n % 4;
  const chord = part.chords[inPart]!;
  const out: Note[] = [];
  const add = (what: Instrument, up: number, at: number, loud: number, long = 0): void => void out.push({ what, up, at, long, loud });

  // The bed: three notes of the chord, quieter in a battle so that the drums have room.
  for (const step of [chord, chord + 2, chord + 4]) add('pad', near(pitch(song, step), 0), 0, mood === 2 ? 0.12 : 0.17, 17);

  const root = near(pitch(song, chord), 0);
  if (mood === 0) {
    add('bass', root, 0, 0.42, 10);
    if (inPart % 2) add('bass', root, 11, 0.26, 4);
  } else {
    const line = mood === 2 ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 6, 8, 14];
    for (const at of line) add('bass', at === 14 ? near(pitch(song, chord + 4), 0) : root, at, at % 8 === 0 ? 0.5 : 0.36, 2);
  }

  // Broken chords, on and off so that they stay a pleasure.
  if (section % 2 === 1 || mood === 1) {
    const steps = [chord, chord + 2, chord + 4, chord + 7, chord + 4, chord + 2];
    const every = song.sparkle === 'drip' ? 3 : 2;
    for (let at = 0, k = 0; at < 16; at += every, k++) add(song.sparkle, near(pitch(song, chord), 0) + pitch(song, steps[k % 6]!) - pitch(song, chord), at, (k % 3 === 0 ? 0.17 : 0.1) * (mood === 2 ? 0.7 : 1));
  }

  // The tune rests in every other part while all is calm.
  if (mood === 2 || section % 4 < 2) {
    for (const [at, long, step] of tuneOf(part, inPart)) add(song.lead, pitch(song, step), at * 2, mood === 2 ? 0.34 : 0.2, long * 2);
  }

  if (mood === 1) {
    add('kick', 0, 0, 0.45);
    add('kick', 0, 10, 0.3);
    for (let at = 2; at < 16; at += 4) add('shaker', 0, at, 0.28);
    if (inPart === 3) for (const at of [12, 14]) add('tom', at === 12 ? 0 : -4, at, 0.3);
  } else if (mood === 2) {
    for (const at of song.drum) add('kick', 0, at, at % 8 === 0 ? 0.62 : 0.45);
    add('snare', 0, 4, 0.5);
    add('snare', 0, 12, 0.5);
    for (let at = 0; at < 16; at += 2) add('hat', 0, at, at % 4 === 2 ? 0.34 : 0.2);
    for (const at of [3, 11]) add(song.metal, song.metal === 'tom' ? 3 : 0, at, 0.24);
    if (inPart === 3) [10, 11, 13, 14, 15].forEach((at, k) => add('tom', 4 - k * 2, at, 0.42));
    // Short calls of the brass.
    for (const at of inPart % 2 ? [6, 14] : [0, 6]) for (const step of [chord, chord + 4]) add('brass', near(pitch(song, step), -2), at, 0.17, 2);
  }
  return out;
}

/** Seconds a sixteenth takes. */
export const sixteenth = (song: Song): number => 60 / song.pace / 4;

/** Follows the fighting: rises at once with shots nearby, and takes a while to calm down. */
export class Mind {
  private heat = 0;
  mood: Mood = 0;

  /** `shots` since the last call, `seconds` ago. */
  feel(shots: number, seconds: number): void {
    this.heat = Math.min(40, this.heat * Math.exp(-seconds / 7) + shots);
    // It must cool well below where it went up, so that it does not flicker.
    if (this.heat > 14) this.mood = 2;
    else if (this.mood === 2) this.mood = this.heat < 4 ? 1 : 2;
    else if (this.heat > 2) this.mood = 1;
    else if (this.heat < 0.4) this.mood = 0;
  }

  calm(): void {
    this.heat = 0;
    this.mood = 0;
  }
}
