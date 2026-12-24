import { FACTIONS, MAPS } from '../sim/catalog';
import { LEVELS } from '../sim/computer';
import { paintGround } from '../render/landscape';
import { closeDropdown, dropdown, stops, type Choice, type Dropdown } from './dropdown';
import { setIcon } from './icons';
import { PALETTE, shortName } from './players';
import { CLOSED, CREDITS, NO_TEAM, SPEEDS, TEAMS, isAlly, mapOf, rowsOf, setMap, setTeam, setType, sortedMaps, take, trouble, type GameType, type MapSort, type Skirmish } from './skirmish';

/** The skirmish setup screen: who plays, on which map and by which rules. */

/** What each computer level does, in the order of LEVELS. */
const LEVEL_NOTES = [
  'Builds slowly and attacks late, with few units',
  'Builds a full base, scouts and attacks in waves',
  'Takes more salvage fields and trains what beats your units',
  'Decides faster, saves its army for big attacks, repairs vehicles',
];

type Switch = 'short' | 'crates' | 'capstones' | 'allyBuild' | 'bridges' | 'instant';
const SWITCHES: readonly { key: Switch; name: string; note: string }[] = [
  { key: 'short', name: 'Short game', note: 'Building, training, research and income are twice as fast' },
  { key: 'crates', name: 'Crates appear', note: 'They fall from the sky. What is inside is a surprise' },
  { key: 'capstones', name: 'Superweapons (Capstones)', note: 'One great weapon for each player' },
  { key: 'allyBuild', name: 'Build off allies', note: 'You and your allies can build in each other’s bases' },
  { key: 'bridges', name: 'Destroyable bridges', note: 'Force fire breaks a bridge, but it takes a lot of shooting' },
  { key: 'instant', name: 'Instant capture', note: '' },
];
const INSTANT_NOTES = ['A player is out once every building but walls is gone', 'A player whose HQ falls is out at once'];

const TYPES: readonly { value: GameType; label: string; note: string }[] = [
  { value: 'battle', label: 'Battle', note: 'You pick the teams' },
  { value: 'free', label: 'Free for all', note: 'Everybody on their own' },
  { value: 'alliance', label: 'Team alliance', note: 'Two teams, as even as can be' },
];
const SORTS: readonly { value: MapSort; label: string }[] = [
  { value: 'name', label: 'Map name ↑' },
  { value: 'nameDown', label: 'Map name ↓' },
  { value: 'players', label: 'Fewest players first' },
  { value: 'playersDown', label: 'Most players first' },
];

export interface SetupScreen {
  refresh: () => void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...inside);
  return e;
}

function swatch(colour: number): HTMLElement {
  const s = make('span', 'swatch');
  s.style.setProperty('--colour', PALETTE[colour]!.colour);
  return s;
}

/** `uiColour` gives a faction's colour for the interface; `changed` is called after every choice. */
export function setupScreen(root: HTMLElement, s: Skirmish, uiColour: (faction: number) => string, changed: () => void): SetupScreen {
  const $ = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const did = (): void => {
    changed();
    refresh();
  };

  // ---- the players -----------------------------------------------------------

  const emblem = (f: number): HTMLElement => {
    const m = make('span', 'emblem');
    setIcon(m, FACTIONS[f]!.id);
    m.style.color = uiColour(f);
    return m;
  };
  const rows = s.rows.map((r, k) => {
    const line = make('div', 'player');
    line.dataset.row = String(k);
    const who: Dropdown | null =
      k === 0
        ? null
        : dropdown<number>(
            'Player',
            () => [...LEVELS.map((level, l) => ({ value: l + 1, label: level.name, note: LEVEL_NOTES[l]! })), { value: CLOSED, label: 'Closed', note: 'Nobody plays here' }],
            () => r.who,
            (v) => {
              r.who = v;
              if (s.type === 'alliance') setType(s, 'alliance');
              did();
            },
            (c) => (r.who === CLOSED ? ['Closed'] : [make('span', 'words', isAlly(s, k) ? 'Ally' : 'Enemy', make('small', '', c.label))]),
          );
    const side = dropdown<number>('Side', () => FACTIONS.map((f, v) => ({ value: v, label: f.name, mark: () => emblem(v) })), () => r.faction, (v) => ((r.faction = v), did()), (c) => [emblem(c.value), shortName(c.value)]);
    const colour = dropdown<number>('Color', () => PALETTE.map((p, v): Choice<number> => ({ value: v, label: p.name, mark: () => swatch(v), ...usedBy('colour', v, k) })), () => r.colour, (v) => (take(s, k, 'colour', v), did()), (c) => [swatch(c.value)]);
    const start = dropdown<number>('Start', () => mapOf(s).hq.map((_, v): Choice<number> => ({ value: v, label: `Start ${v + 1}`, ...usedBy('start', v, k) })), () => r.start, (v) => (take(s, k, 'start', v), did()), (c) => [String(c.value + 1)]);
    const team = dropdown<number>(
      'Team',
      () => [...TEAMS.map((t, v) => ({ value: v, label: t.name, mark: () => make('span', 'greek', t.sign) })), { value: NO_TEAM, label: 'None', note: 'On their own', mark: () => make('span', 'greek', '–') }],
      () => r.team,
      (v) => (setTeam(s, k, v), did()),
    );
    const all = [who, side, colour, start, team].filter((d) => d !== null);
    line.append(who ? who.button : make('span', 'you', 'You'), side.button, colour.button, start.button, team.button);
    return { line, all, who };
  });
  $('#su-rows').replaceChildren(...rows.map((r) => r.line));

  /** Says in a list that a colour or start is another row's: choosing it swaps the two. */
  function usedBy(what: 'colour' | 'start', v: number, row: number): { note?: string } {
    const k = rowsOf(s).findIndex((r) => r[what] === v && r.who !== CLOSED);
    return k < 0 || k === row ? {} : { note: k === 0 ? 'Yours: swaps' : `Player ${k + 1}: swaps` };
  }

  // ---- the rules ---------------------------------------------------------------

  const switches = SWITCHES.map(({ key, name, note }) => {
    const small = make('small', '', note);
    const b = make('button', 'switch', make('i'), make('span', 'words', name, small));
    b.type = 'button';
    b.dataset.option = key;
    b.setAttribute('role', 'switch');
    b.addEventListener('click', () => {
      s[key] = !s[key];
      did();
    });
    return { b, key, small };
  });
  $('#su-switches').replaceChildren(...switches.map((w) => w.b));
  const speed = stops('Game speed', SPEEDS.length, () => s.speed, (k) => SPEEDS[k]!.name, (k) => ((s.speed = k), did()));
  const credits = stops('Credits', CREDITS.length, () => CREDITS.indexOf(s.credits), (k) => CREDITS[k]!.toLocaleString('en-US'), (k) => ((s.credits = CREDITS[k]!), did()));
  $('#su-speed').replaceChildren(speed.root);
  $('#su-credits').replaceChildren(credits.root);

  // ---- the map -----------------------------------------------------------------

  const thumbs = new Map<number, string>();
  const thumb = (k: number): HTMLElement => {
    let url = thumbs.get(k);
    if (!url) {
      const c = document.createElement('canvas');
      paintGround(MAPS[k]!, c);
      thumbs.set(k, (url = c.toDataURL()));
    }
    const img = make('img', 'thumb');
    img.src = url;
    img.alt = '';
    return img;
  };
  const players = (k: number): string => `${MAPS[k]!.hq.length} players`;
  const sort = dropdown<MapSort>('Sort maps', () => SORTS, () => s.sort, (v) => ((s.sort = v), did()));
  const map = dropdown<number>(
    'Map',
    () => sortedMaps(s.sort).map((k) => ({ value: k, label: MAPS[k]!.name, note: players(k), mark: () => thumb(k) })),
    () => s.map,
    (k) => (setMap(s, k), did()),
    (c) => [make('span', 'words', c.label, make('small', '', players(c.value)))],
  );
  const type = dropdown<GameType>('Game type', () => TYPES, () => s.type, (v) => (setType(s, v), did()));
  $('#su-type').replaceChildren(type.button);
  $('#su-map').replaceChildren(map.button);
  $('#su-sort').replaceChildren(sort.button);
  const picture = $<HTMLCanvasElement>('#su-picture');
  let painted = -1;
  const drawMap = (): void => {
    const m = mapOf(s);
    if (painted !== s.map) {
      painted = s.map;
      paintGround(m, picture);
      $('#su-preview').style.setProperty('--shape', String(m.width / m.height));
    }
    $('#su-starts').replaceChildren(
      ...m.hq.map(([x, y], v) => {
        const k = rowsOf(s).findIndex((r) => r.start === v && r.who !== CLOSED);
        const b = make('button', 'spot', String(v + 1));
        b.type = 'button';
        b.dataset.start = String(v);
        b.style.left = `${((x + 2) / m.width) * 100}%`;
        b.style.top = `${((y + 2) / m.height) * 100}%`;
        b.style.setProperty('--colour', k < 0 ? '#59636c' : PALETTE[s.rows[k]!.colour]!.colour);
        b.classList.toggle('mine', k === 0);
        b.setAttribute('aria-label', `Start ${v + 1}: ${k < 0 ? 'free' : k === 0 ? 'yours' : `player ${k + 1}`}`);
        b.addEventListener('click', () => {
          take(s, 0, 'start', v);
          did();
        });
        return b;
      }),
    );
  };

  // ---- all of it -----------------------------------------------------------------

  function refresh(): void {
    closeDropdown();
    const n = mapOf(s).hq.length;
    rows.forEach(({ line, all, who }, k) => {
      line.hidden = k >= n;
      const closed = s.rows[k]!.who === CLOSED;
      line.classList.toggle('closed', closed);
      line.classList.toggle('ally', !closed && isAlly(s, k));
      line.style.setProperty('--colour', closed ? 'transparent' : PALETTE[s.rows[k]!.colour]!.colour);
      for (const d of all) {
        d.refresh();
        if (d !== who) d.button.disabled = closed;
      }
    });
    root.dataset.players = String(n);
    $('#su-room').textContent = MAPS.some((m) => m.hq.length > n) ? `${mapOf(s).name} has room for ${n} players. For more, pick a larger map.` : '';
    for (const { b, key, small } of switches) {
      b.setAttribute('aria-checked', String(s[key]));
      if (key === 'instant') small.textContent = INSTANT_NOTES[s.instant ? 1 : 0]!;
    }
    speed.refresh();
    credits.refresh();
    $('#su-speed-now').textContent = SPEEDS[s.speed]!.name;
    $('#su-credits-now').textContent = s.credits.toLocaleString('en-US');
    for (const d of [sort, map, type]) d.refresh();
    drawMap();
    const why = trouble(s);
    $('#su-trouble').textContent = why;
    $<HTMLButtonElement>('#mm-start').disabled = why !== '';
  }
  refresh();
  return { refresh };
}
