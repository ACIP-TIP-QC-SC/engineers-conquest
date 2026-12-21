/**
 * Short confirmation tones made with WebAudio, so no audio files are needed.
 * iPadOS allows sound only after a tap, so `unlock()` runs on the first touch.
 * Real sounds and voice lines replace these in the sound phase.
 */

export type ToneKind = 'select' | 'order' | 'cancel' | 'group' | 'alert';

const TONES: Record<ToneKind, { freq: number; to: number; ms: number }> = {
  select: { freq: 660, to: 880, ms: 70 },
  order: { freq: 520, to: 390, ms: 90 },
  cancel: { freq: 300, to: 200, ms: 110 },
  group: { freq: 740, to: 990, ms: 120 },
  /** Base under attack: two falling notes' worth in one sweep. */
  alert: { freq: 880, to: 440, ms: 260 },
};

export class Sound {
  private ctx: AudioContext | null = null;
  private last = 0;
  volume = 0.12;

  /** Call from a touch or click handler. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      this.ctx = null;
    }
  }

  play(kind: ToneKind): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Several orders in one frame make one tone.
    if (now - this.last < 0.04) return;
    this.last = now;
    const tone = TONES[kind];
    const end = now + tone.ms / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(tone.freq, now);
    osc.frequency.exponentialRampToValueAtTime(tone.to, end);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(this.volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(end + 0.02);
  }
}
