import { FACTIONS } from '../sim/catalog';
import chemical from './pictures/chemical.webp';
import civil from './pictures/civil.webp';
import allFour from './pictures/default.webp';
import electrical from './pictures/electrical.webp';
import mechanical from './pictures/mechanical.webp';

const PICTURES: Record<string, string> = { civil, mechanical, electrical, chemical, default: allFour };

/** Puts the picture of a faction behind the main menu, or with null the one of all four. */
export function showMenuPicture(menu: HTMLElement, faction: number | null): void {
  const name = faction === null ? 'default' : FACTIONS[faction]!.id;
  menu.dataset.picture = name;
  menu.style.setProperty('--art', `url("${PICTURES[name]}")`);
}
