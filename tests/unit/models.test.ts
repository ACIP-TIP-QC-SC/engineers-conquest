import { describe, expect, it } from 'vitest';
import { Kit } from '../../src/render/kit';
import { UNIT_MODELS } from '../../src/render/models/units';
import { UNITS } from '../../src/sim/catalog';

const parts = (id: string): ((k: Kit) => void)[] => [UNIT_MODELS[id]!.base, UNIT_MODELS[id]!.top].filter((p) => p !== undefined);
const build = (make: (k: Kit) => void, simple = false): Kit => {
  const k = new Kit(simple);
  make(k);
  return k;
};

describe('unit models', () => {
  it('has a model for every unit, and none left over', () => {
    expect(Object.keys(UNIT_MODELS).sort()).toEqual(UNITS.map((u) => u.id).sort());
  });

  it.each(UNITS.map((u) => u.id))('%s is light enough for a battle of 1,000', (id) => {
    const count = (simple: boolean): number => parts(id).reduce((n, p) => n + build(p, simple).triangles, 0);
    expect(count(false)).toBeLessThan(1700);
    expect(count(true)).toBeLessThan(750);
    expect(count(true)).toBeLessThan(count(false));
  });

  it.each(UNITS.map((u) => u.id))('%s has a proper number at every corner and stands on the ground', (id) => {
    const flies = ['gyro', 'drone', 'duster', 'crane'].includes(UNITS.find((u) => u.id === id)!.look);
    let low = Infinity;
    for (const p of parts(id)) {
      const g = build(p).geometry();
      for (const a of Object.values(g.attributes)) expect((a.array as Float32Array).every(Number.isFinite)).toBe(true);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      low = Math.min(low, min.y);
      // Nothing sticks out farther than a railgun.
      expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThan(2.2);
    }
    if (!flies) {
      expect(low).toBeGreaterThan(-0.08);
      expect(low).toBeLessThan(0.1);
    }
  });
});
