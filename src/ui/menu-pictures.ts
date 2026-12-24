import { FACTIONS } from '../sim/catalog';
import chemical from './pictures/chemical.webp';
import civil from './pictures/civil.webp';
import electrical from './pictures/electrical.webp';
import mechanical from './pictures/mechanical.webp';

/** The picture behind the main menu for each faction, taken from the game with its own models and maps. */
const PICTURES: Record<string, string> = { civil, mechanical, electrical, chemical };

export function menuPicture(faction: number): string {
  return PICTURES[FACTIONS[faction]!.id] ?? civil;
}
