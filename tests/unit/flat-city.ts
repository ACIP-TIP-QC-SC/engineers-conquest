import { MAPS, makeMap, type MapDef, type MapShapes } from '../../src/sim/catalog';
import raw from './fixtures/flat-city.json';

/**
 * Tests about units and buildings, not about terrain, play on the first version
 * of Map 1: flat and small. Importing this file puts it in Map 1's place (for
 * the one test file that imports it).
 */
export const MAP1: MapDef = makeMap(raw as unknown as MapShapes);
(MAPS as MapDef[])[0] = MAP1;
