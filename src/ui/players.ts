import { FACTIONS } from '../sim/catalog';

/** The colours a player can have, in the order the setup screen lists them. MatchSetup.colours holds numbers in this list. */
export const PALETTE: readonly { name: string; colour: string }[] = [
  { name: 'Blue', colour: '#4391ff' },
  { name: 'Red', colour: '#ff4d42' },
  { name: 'Yellow', colour: '#ffe04a' },
  { name: 'Green', colour: '#6df07c' },
  { name: 'Orange', colour: '#ff8f26' },
  { name: 'Violet', colour: '#a56bff' },
  { name: 'Pink', colour: '#ff93d4' },
  { name: 'Cyan', colour: '#46e6ee' },
];
const [BLUE, RED, YELLOW, GREEN] = [0, 1, 2, 3];

/** The players of a match as the screen shows them: their colours and names. The player at the iPad is always player 0. */
export interface PlayerLook {
  /** The player's side: those on side 0 are the player and allies. */
  side: number;
  /** Colour of dots on the minimap, trim and health bar edges. */
  colour: string;
  /** "You", "Ally" for an only ally, "Enemy" for an only other player, or the colour's name. */
  name: string;
}

/** How each player looks. `colours` are numbers in PALETTE; matches from before players chose them have green, then blue for an ally, red and yellow. */
export function playerLooks(sides: readonly number[], colours: readonly number[] = oldColours(sides)): PlayerLook[] {
  const allies = sides.filter((side, p) => p > 0 && side === 0).length;
  return sides.map((side, p) => {
    const { name, colour } = PALETTE[colours[p] ?? p] ?? PALETTE[0]!;
    return { side, colour, name: p === 0 ? 'You' : side === 0 && allies === 1 ? 'Ally' : sides.length === 2 ? 'Enemy' : name };
  });
}

function oldColours(sides: readonly number[]): number[] {
  if (sides.length <= 2) return [GREEN, RED];
  const others = sides.map((_, p) => p).slice(1);
  const slots = [...others.filter((p) => sides[p] === 0), ...others.filter((p) => sides[p] !== 0)];
  return sides.map((_, p) => (p === 0 ? GREEN : [BLUE, RED, YELLOW][slots.indexOf(p)] ?? p));
}

/** "Civil Engineering" is "Civil" on a button. */
export function shortName(f: number): string {
  return FACTIONS[f]!.name.replace(' Engineering', '');
}
