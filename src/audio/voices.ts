/**
 * Voice lines: which one is said when. The lines are in data/voice-lines.json. Each has a
 * placeholder; a recording in data/voices/recorded/ with the line's id as its name wins.
 */
import script from '../../data/voice-lines.json';

export type Speaker = 'base' | 'civil' | 'mechanical' | 'electrical' | 'chemical';
export type BaseEvent =
  | 'start' | 'built' | 'unit' | 'research' | 'refused' | 'power' | 'poor' | 'attack' | 'harvester' | 'lost' | 'cleared' | 'taken' | 'driven'
  | 'charging' | 'ready' | 'launched' | 'incoming' | 'out' | 'won' | 'defeat';
export type UnitEvent = 'select' | 'order' | 'attack' | 'hit' | 'lost';

export interface Line {
  id: string;
  who: Speaker;
  event: string;
  text: string;
}
export const LINES = script.lines as readonly Line[];

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'));
const placeholders = import.meta.glob('../../data/voices/placeholder/*.mp3', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const recorded = import.meta.glob('../../data/voices/recorded/*.{m4a,mp3}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
/** The file of each line. */
export const FILES = new Map([...Object.entries(placeholders), ...Object.entries(recorded)].map(([path, url]) => [nameOf(path), url]));

/** Who is speaking, for the captions. */
export const SPEAKER_NAMES: Record<Speaker, string> = {
  base: 'Site office',
  civil: 'Civil crew',
  mechanical: 'Mechanical crew',
  electrical: 'Electrical crew',
  chemical: 'Chemical crew',
};

/** Seconds before the same news may be said again, and whether it may cut in on small talk. */
const NEWS: Record<BaseEvent, { rest: number; urgent?: boolean }> = {
  start: { rest: 0 },
  built: { rest: 10 },
  unit: { rest: 25 },
  research: { rest: 0 },
  refused: { rest: 5 },
  power: { rest: 45 },
  poor: { rest: 45 },
  attack: { rest: 25, urgent: true },
  harvester: { rest: 30, urgent: true },
  lost: { rest: 12 },
  cleared: { rest: 20 },
  taken: { rest: 5 },
  driven: { rest: 10, urgent: true },
  charging: { rest: 5, urgent: true },
  ready: { rest: 5 },
  launched: { rest: 5, urgent: true },
  incoming: { rest: 5, urgent: true },
  out: { rest: 5 },
  won: { rest: 0, urgent: true },
  defeat: { rest: 0, urgent: true },
};
/** The same for what crews say. */
const TALK: Record<UnitEvent, number> = { select: 2.5, order: 4, attack: 4, hit: 25, lost: 18 };
/** Seconds of quiet between two lines, and after which waiting news is old. */
const GAP = 0.35;
const STALE = 5;

/** Decides what is said. Times in seconds. */
export class Speech {
  private readonly said = new Map<string, number>();
  private readonly turn = new Map<string, number>();
  private readonly waiting: { line: Line; since: number }[] = [];
  private busyUntil = -1;
  private urgentUntil = -1;

  constructor(private readonly say: (line: Line) => number) {}

  /** News from the base. */
  news(event: BaseEvent, now: number): void {
    const rule = NEWS[event];
    if (!this.rested(`base ${event}`, rule.rest, now)) return;
    const line = this.next('base', event);
    if (!line) return;
    if (rule.urgent && now >= this.urgentUntil) {
      this.waiting.length = 0;
      this.speak(line, now);
      this.urgentUntil = this.busyUntil;
    } else if (now >= this.busyUntil) this.speak(line, now);
    else if (this.waiting.length < 2) this.waiting.push({ line, since: now });
  }

  /** Something a crew says, when nobody else is talking. */
  talk(who: Speaker, event: UnitEvent, now: number): void {
    if (now < this.busyUntil || this.waiting.length) return;
    if (!this.rested(`crew ${event}`, TALK[event], now)) return;
    const line = this.next(who, event);
    if (line) this.speak(line, now);
  }

  /** Call now and then: says what waited. */
  update(now: number): void {
    while (this.waiting.length && now - this.waiting[0]!.since > STALE) this.waiting.shift();
    if (now >= this.busyUntil && this.waiting.length) this.speak(this.waiting.shift()!.line, now);
  }

  clear(): void {
    this.said.clear();
    this.waiting.length = 0;
    this.busyUntil = this.urgentUntil = -1;
  }

  private rested(key: string, rest: number, now: number): boolean {
    if (now - (this.said.get(key) ?? -1e9) < rest) return false;
    this.said.set(key, now);
    return true;
  }

  /** The lines of an event take turns. */
  private next(who: Speaker, event: string): Line | undefined {
    const lines = LINES.filter((l) => l.who === who && l.event === event);
    const key = `${who} ${event}`;
    const k = this.turn.get(key) ?? Math.floor(Math.random() * lines.length);
    this.turn.set(key, k + 1);
    return lines[k % lines.length];
  }

  private speak(line: Line, now: number): void {
    this.busyUntil = now + this.say(line) + GAP;
  }
}
