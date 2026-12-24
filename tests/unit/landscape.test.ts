import { describe, expect, it } from 'vitest';
import { Kit } from '../../src/render/kit';
import { Heights } from '../../src/render/landscape';
import { cityBlock } from '../../src/render/models/city';
import { HEAPS, NATURE } from '../../src/render/models/nature';
import { MAPS } from '../../src/sim/catalog';
import { MOUNTAIN, RAMP } from '../../src/sim/terrain';

describe.each(MAPS.map((m) => [m.name, m] as const))('%s as drawn', (_, map) => {
  const heights = new Heights(map.ground);

  it('covers the map without holes or folded ground', () => {
    const g = heights.geometry(true);
    const p = g.getAttribute('position');
    const index = g.index!;
    let area = 0;
    for (let k = 0; k < index.count; k += 3) {
      const [a, b, c] = [index.getX(k), index.getX(k + 1), index.getX(k + 2)];
      const twice = (p.getX(c) - p.getX(a)) * (p.getZ(b) - p.getZ(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
      expect(twice).toBeGreaterThan(-0.02);
      area += twice / 2;
    }
    expect(area).toBeCloseTo(map.width * map.height, 0);
  });

  it('draws the ground where units stand on it', () => {
    const { kind } = map.ground;
    for (let c = 0; c < kind.length; c += 7) {
      if (kind[c] === MOUNTAIN || kind[c] === RAMP || kind[c]! > 2) continue;
      const [x, z] = [(c % map.width) + 0.5, Math.floor(c / map.width) + 0.5];
      expect(heights.shownAt(x, z)).toBeCloseTo(heights.at(x, z), 5);
    }
  });
});

describe('scenery', () => {
  it('is light: plants, scrap and city blocks', () => {
    // A tree close by has leaves of its own; from the usual height the next level is drawn.
    for (const make of [...Object.values(NATURE), ...HEAPS]) {
      const [full, simple] = [false, true].map((s) => {
        const k = new Kit(s);
        make(k);
        return k.triangles;
      });
      expect(full).toBeLessThan(make === NATURE.tree ? 1250 : 750);
      expect(simple).toBeLessThan(200);
    }
    for (let seed = 0; seed < 30; seed++) {
      const k = new Kit(1);
      cityBlock(k, 0, 0, 0, 8, 8, seed, { roof: 0xffffff, tree: 0x4c6a34 });
      expect(k.triangles).toBeLessThan(2600);
      // Nothing hangs over the street, where units drive.
      const g = k.geometry();
      g.computeBoundingBox();
      expect(Math.max(-g.boundingBox!.min.x, g.boundingBox!.max.x, -g.boundingBox!.min.z, g.boundingBox!.max.z)).toBeLessThan(4.3);
    }
  });
});
