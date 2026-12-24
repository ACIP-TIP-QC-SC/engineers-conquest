import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/sim/catalog';
import { CLOSED, NO_TEAM, fromOldMenu, freshSkirmish, isAlly, matchMaps, matchOf, playing, readSkirmish, rowsOf, setMap, setTeam, setType, sidesOf, sortedMaps, take, trouble } from '../../src/ui/skirmish';
import { PALETTE, playerLooks } from '../../src/ui/players';

/** What the skirmish screen makes of the choices. */

const CANYON = MAPS.findIndex((m) => m.name === 'Canyon Crossing');
const unique = (list: readonly number[]): boolean => new Set(list).size === list.length;

describe('the skirmish setup', () => {
  it('starts as the game always was: one Moderate enemy on Snowline City', () => {
    const { setup, factions } = matchOf(freshSkirmish());
    expect(factions).toEqual([0, 1]);
    expect(setup).toMatchObject({ map: 0, sides: [0, 1], levels: [0, 2], starts: [0, 1], capstones: 1, credits: 5000, speed: 100, short: 0, crates: 0, bridges: 0, allyBuild: 0, instant: 1, fog: 1 });
    expect(playerLooks(setup.sides!, setup.colours).map((l) => l.name)).toEqual(['You', 'Enemy']);
  });

  it('numbers the sides without gaps, you on the first; those without a team are alone', () => {
    const s = freshSkirmish();
    const rows = s.rows.slice(0, 6);
    [3, 1, NO_TEAM, 3, 1, NO_TEAM].forEach((team, k) => (rows[k]!.team = team));
    expect(sidesOf(rows)).toEqual([0, 1, 2, 0, 1, 3]);
    expect([1, 2, 3].map((k) => isAlly(s, k))).toEqual([false, false, true]);
  });

  it('on every map, all rows get a start and a color of their own, whatever type of game', () => {
    for (const map of matchMaps()) {
      for (const type of ['alliance', 'free', 'battle'] as const) {
        const s = freshSkirmish();
        setMap(s, map);
        setType(s, type);
        const n = MAPS[map]!.hq.length;
        const { setup, factions } = matchOf(s);
        expect(factions).toHaveLength(n);
        expect([...setup.starts!].sort((a, b) => a - b)).toEqual([...MAPS[map]!.hq.keys()]);
        expect(unique(setup.colours!)).toBe(true);
        expect(trouble(s)).toBe('');
        expect(new Set(setup.sides).size).toBe(type === 'free' ? n : 2);
      }
    }
  });

  it('puts allies where the map wants them', () => {
    const s = freshSkirmish();
    setMap(s, CANYON);
    const { starts, sides } = matchOf(s).setup;
    expect(starts!.filter((_, p) => sides![p] === 0)).toEqual([0, MAPS[CANYON]!.ally]);
  });

  it('swaps a color or start that is taken, and leaves closed rows out', () => {
    const s = freshSkirmish();
    setMap(s, CANYON);
    const [mine, theirs] = [s.rows[0]!.colour, s.rows[6]!.colour];
    take(s, 0, 'colour', theirs);
    expect([s.rows[0]!.colour, s.rows[6]!.colour]).toEqual([theirs, mine]);
    const [here, there] = [s.rows[0]!.start, s.rows[1]!.start];
    take(s, 0, 'start', there);
    expect([s.rows[0]!.start, s.rows[1]!.start]).toEqual([there, here]);
    s.rows[2]!.who = CLOSED;
    const { setup, factions } = matchOf(s);
    expect(factions).toHaveLength(3);
    expect(setup.starts).toEqual([0, 1, 3].map((k) => s.rows[k]!.start));
  });

  it('does not start without an enemy', () => {
    const s = freshSkirmish();
    setTeam(s, 1, s.rows[0]!.team);
    expect(trouble(s)).toContain('your team');
    s.rows[1]!.who = CLOSED;
    expect(trouble(s)).toContain('at least one');
  });

  it('reads back what it saved, and mends what is damaged', () => {
    const s = freshSkirmish();
    setMap(s, CANYON);
    setTeam(s, 2, 4);
    Object.assign(s, { crates: true, instant: false, speed: 2, credits: 20000, sort: 'nameDown' });
    expect(readSkirmish(JSON.parse(JSON.stringify(s)))).toEqual(s);
    for (const bad of [null, 'x', { rows: 5, map: 99, speed: 7, credits: 1, type: 'x' }, { rows: [{ colour: 0 }, { colour: 0, start: 40, team: 77, who: 9 }] }, { map: CANYON, rows: [{ start: 1 }, { start: 1 }] }]) {
      const r = readSkirmish(bad);
      expect(trouble(r)).toBe('');
      expect(unique(r.rows.map((x) => x.colour))).toBe(true);
      expect(unique(rowsOf(r).map((x) => x.start))).toBe(true);
      expect(r.rows.every((x) => PALETTE[x.colour])).toBe(true);
    }
  });

  it('takes over the choices of the old menu', () => {
    const two = fromOldMenu({ faction: 2, enemy: 3, map: 2, level: 4, capstones: false, teams: true, others: [1, 2, 3] });
    expect(matchOf(two)).toMatchObject({ factions: [2, 3], setup: { map: 2, levels: [0, 4], capstones: 0 } });
    // The old ally was listed first.
    const four = fromOldMenu({ faction: 0, enemy: 3, map: CANYON, level: 1, teams: true, others: [1, 2, 3] });
    const { factions, setup } = matchOf(four);
    expect(setup.sides!.map((side, p) => [side, factions[p]])).toEqual([[0, 0], [1, 2], [0, 1], [1, 3]]);
    expect(new Set(matchOf(fromOldMenu({ map: CANYON, teams: false })).setup.sides).size).toBe(4);
    expect(playing(fromOldMenu({})).length).toBe(2);
  });

  it('sorts the maps both ways', () => {
    const names = (sort: 'name' | 'nameDown' | 'players' | 'playersDown'): string[] => sortedMaps(sort).map((k) => MAPS[k]!.name);
    expect(names('nameDown')).toEqual([...names('name')].reverse());
    const sizes = sortedMaps('players').map((k) => MAPS[k]!.hq.length);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sortedMaps('playersDown').map((k) => MAPS[k]!.hq.length)).toEqual([...sizes].reverse());
  });
});
