import { FACTIONS } from '../sim/catalog';

/** The players of a match as the screen shows them: their colours and names. The player at the iPad is always player 0. */
export interface PlayerLook {
  /** The player's side: those on side 0 are the player and allies. */
  side: number;
  /** Colour of dots on the minimap, trim and health bar edges. */
  colour: string;
  /** "You", "Ally", "Enemy", or the colour's name in a match of four. */
  name: string;
}

const GREEN = '#7dff8a';
const BLUE = '#4da3ff';
const RED = '#ff5a4a';
const YELLOW = '#ffd23f';

/** How each player looks. With two, you are green and the enemy red; with four, the ally is blue, or player 1 without teams. */
export function playerLooks(sides: readonly number[]): PlayerLook[] {
  if (sides.length <= 2) {
    return sides.map((side, p) => ({ side, colour: p === 0 ? GREEN : RED, name: p === 0 ? 'You' : 'Enemy' }));
  }
  const slots = slotsOf(sides);
  return sides.map((side, p) => {
    if (p === 0) return { side, colour: GREEN, name: 'You' };
    const slot = slots.indexOf(p);
    return { side, colour: [BLUE, RED, YELLOW][slot]!, name: side === 0 ? 'Ally' : ['Blue', 'Red', 'Yellow'][slot]! };
  });
}

/** The other players in the order blue, red, yellow: an ally first, then the rest as they come. */
export function slotsOf(sides: readonly number[]): number[] {
  const others = sides.map((_, p) => p).slice(1);
  return [...others.filter((p) => sides[p] === 0), ...others.filter((p) => sides[p] !== 0)];
}

/** "Civil Engineering" is "Civil" on a button. */
export function shortName(f: number): string {
  return FACTIONS[f]!.name.replace(' Engineering', '');
}
