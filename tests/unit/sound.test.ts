import { describe, expect, it } from 'vitest';
import { Around, engineOf, hitSound, placeSound, shotSound } from '../../src/audio/battle';
import { Limits, MOST } from '../../src/audio/limits';
import { BARS, Mind, SONGS, barNotes, tuneOf } from '../../src/audio/music';
import { BAND, RATE, SOUNDS, menu } from '../../src/audio/synth';
import { FILES, LINES, Speech, type Line } from '../../src/audio/voices';
import { FACTIONS, UNITS, WEAPONS } from '../../src/sim/catalog';

describe('the sounds made by code', () => {
  const cooked = menu().map((m) => ({ ...m, data: m.make() }));

  it('are clean: no broken numbers, nothing too loud, never silent, no click at the end', () => {
    for (const { name, take, data } of cooked) {
      const peak = data.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
      expect(peak, `${name} ${take}`).toBeGreaterThan(0.15);
      expect(peak, `${name} ${take}`).toBeLessThanOrEqual(1.0001);
      if (!(name in SOUNDS && SOUNDS[name as keyof typeof SOUNDS].loop)) expect(Math.abs(data[data.length - 1]!), `${name} ${take}`).toBeLessThan(0.02);
    }
  });

  it('that go on run from their end into their start', () => {
    for (const { name, data } of cooked) {
      if (!(name in SOUNDS && SOUNDS[name as keyof typeof SOUNDS].loop)) continue;
      let step = 0;
      for (let n = 1; n < data.length; n++) step = Math.max(step, Math.abs(data[n]! - data[n - 1]!));
      expect(Math.abs(data[0]! - data[data.length - 1]!), name).toBeLessThanOrEqual(step * 1.01);
    }
  });

  it('take little memory', () => {
    expect(cooked.reduce((sum, c) => sum + c.data.byteLength, 0)).toBeLessThan(20e6);
    expect(RATE).toBe(32_000);
  });
});

describe('battle sounds', () => {
  it('every weapon can be heard', () => {
    for (const w of WEAPONS) {
      const [shot, hit] = [shotSound(w), hitSound(w)];
      expect(shot !== null || hit[1] > 0, `weapon ${w.index}`).toBe(true);
      if (shot) expect(SOUNDS[shot[0]]).toBeDefined();
      expect(SOUNDS[hit[0]]).toBeDefined();
    }
    for (const u of UNITS) {
      const engine = engineOf(u.look);
      if (u.look !== 'infantry') expect(SOUNDS[engine!].loop).toBe(true);
    }
  });

  it('are loudest in the middle, on the right side, and gone far away', () => {
    const ear = { x: 50, z: 50, far: 40 };
    const middle = placeSound(ear, 50, 50);
    const right = placeSound(ear, 65, 50);
    expect(middle.side).toBe(0);
    expect(right.side).toBeGreaterThan(0.2);
    expect(right.loud).toBeLessThan(middle.loud);
    expect(placeSound(ear, 35, 50).side).toBeCloseTo(-right.side);
    expect(placeSound(ear, 120, 50).loud).toBe(0);
    expect(placeSound({ ...ear, far: 80 }, 50, 50).loud).toBeLessThan(middle.loud);
  });

  it('never pile up', () => {
    const limits = new Limits();
    let n = 0;
    for (let k = 0; k < 500; k++) if (limits.admit(`kind ${k % 40}`, 0.5, k * 0.001, 2, k * 0.001)) n++;
    expect(n).toBeLessThanOrEqual(MOST);
    // A louder one still gets in, and room comes back.
    expect(limits.admit('Capstone', 1, 0.6, 2, 0.6)).toBe(true);
    expect(limits.admit('kind 1', 0.5, 9, 2, 9)).toBe(true);
  });

  it('many engines make one louder one', () => {
    const [one, ten] = [1, 10].map((n) => {
      const a = new Around({ x: 0, z: 0, far: 40 });
      for (let k = 0; k < n; k++) a.add('treads', 5, 0, 0.2);
      return a.result().treads!;
    });
    expect(ten!.loud).toBeGreaterThan(one!.loud * 2);
    expect(ten!.loud).toBeLessThanOrEqual(0.8);
    expect(ten!.side).toBeCloseTo(one!.side);
  });
});

describe('music', () => {
  it('has a song for every faction, with whole bars', () => {
    expect(SONGS).toHaveLength(FACTIONS.length);
    for (const song of SONGS) {
      for (const part of song.parts) {
        expect(part.chords).toHaveLength(4);
        const bars = part.tune.split('|');
        expect(bars).toHaveLength(4);
        for (let b = 0; b < 4; b++) {
          expect(bars[b]!.trim().split(/\s+/)).toHaveLength(8);
          for (const [at, long, step] of tuneOf(part, b)) {
            expect(at + long).toBeLessThanOrEqual(8);
            expect(Number.isInteger(step)).toBe(true);
          }
        }
      }
      for (let bar = 0; bar < BARS; bar++) {
        for (const mood of [0, 1, 2] as const) {
          for (const n of barNotes(song, bar, mood)) {
            expect(BAND[n.what]).toBeDefined();
            expect(n.at).toBeGreaterThanOrEqual(0);
            expect(n.at).toBeLessThan(16);
            expect(Math.abs(n.up)).toBeLessThanOrEqual(30);
          }
        }
        expect(barNotes(song, bar, 2).length).toBeGreaterThan(barNotes(song, bar, 0).length);
      }
    }
  });

  it('rises with a fight and calms down after it', () => {
    const mind = new Mind();
    mind.feel(1, 0.07);
    expect(mind.mood).toBe(0);
    for (let k = 0; k < 30; k++) mind.feel(2, 0.07);
    expect(mind.mood).toBe(2);
    for (let k = 0; k < 15 * 6; k++) mind.feel(0, 0.07);
    expect(mind.mood).toBe(2);
    for (let k = 0; k < 15 * 60; k++) mind.feel(0, 0.07);
    expect(mind.mood).toBe(0);
  });
});

describe('voice lines', () => {
  it('each have a file, and every file a line', () => {
    expect(new Set(LINES.map((l) => l.id)).size).toBe(LINES.length);
    for (const l of LINES) expect(FILES.has(l.id), l.id).toBe(true);
    for (const id of FILES.keys()) expect(LINES.some((l) => l.id === id), id).toBe(true);
    for (const f of FACTIONS) for (const event of ['select', 'order', 'attack', 'hit', 'lost']) expect(LINES.some((l) => l.who === f.id && l.event === event), `${f.id} ${event}`).toBe(true);
  });

  const listen = (): { speech: Speech; said: Line[] } => {
    const said: Line[] = [];
    return { said, speech: new Speech((l) => (said.push(l), 2)) };
  };

  it('do not talk over each other, and news comes before small talk', () => {
    const { speech, said } = listen();
    speech.talk('civil', 'select', 0);
    speech.talk('civil', 'order', 1);
    expect(said).toHaveLength(1);
    speech.news('built', 1);
    expect(said).toHaveLength(1);
    speech.update(2.5);
    expect(said[1]!.event).toBe('built');
    // Trouble cuts in at once.
    speech.news('attack', 3);
    expect(said[2]!.event).toBe('attack');
    speech.news('attack', 10);
    expect(said).toHaveLength(3);
    speech.news('attack', 40);
    expect(said).toHaveLength(4);
  });

  it('take turns, and old news is dropped', () => {
    const { speech, said } = listen();
    for (let k = 0; k < 4; k++) speech.talk('chemical', 'select', k * 10);
    expect(new Set(said.map((l) => l.id)).size).toBeGreaterThan(1);
    speech.news('launched', 50);
    speech.news('lost', 50.1);
    speech.update(60);
    expect(said[said.length - 1]!.event).toBe('launched');
  });
});
