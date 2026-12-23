import { describe, expect, it } from 'vitest';
import { Kit } from '../../src/render/kit';
import { BUILDING_MODELS, scaffold } from '../../src/render/models/buildings';
import { UNIT_MODELS } from '../../src/render/models/units';
import { BUILDINGS, UNITS } from '../../src/sim/catalog';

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

describe('building models', () => {
  it('has a model for every building, and none left over', () => {
    expect(Object.keys(BUILDING_MODELS).sort()).toEqual(BUILDINGS.map((b) => b.id).sort());
  });

  it('gives a gun that turns to every defense and to nothing else, and joins to every wall', () => {
    for (const b of BUILDINGS) {
      expect(BUILDING_MODELS[b.id]!.top !== undefined, b.id).toBe(b.weapon >= 0);
      expect(BUILDING_MODELS[b.id]!.arm !== undefined, b.id).toBe(b.role === 'wall');
    }
  });

  it.each(BUILDINGS.map((b) => b.id))('%s is light, stands on the ground and keeps to its tiles', (id) => {
    const b = BUILDINGS.find((x) => x.id === id)!;
    const { base, top, arm } = BUILDING_MODELS[id]!;
    const most = b.role === 'wall' ? 120 : b.role === 'fence' ? 400 : 4000;
    expect(build(base).triangles).toBeLessThan(most);
    expect(build(base, true).triangles).toBeLessThan(b.role === 'wall' ? most : most / 2);
    if (arm) expect(build(arm).triangles).toBeLessThan(most);
    for (const [part, room] of [[base, 0.3], [top, 1], [arm, 0]] as const) {
      if (!part) continue;
      const g = build(part).geometry();
      for (const a of Object.values(g.attributes)) expect((a.array as Float32Array).every(Number.isFinite)).toBe(true);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(b.w / 2 + room);
      expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(b.h / 2 + room);
      expect(max.y).toBeLessThan(4);
      if (part === base) expect(min.y).toBeLessThan(0.05);
    }
  });

  it('puts scaffolding round a site of any size, one storey high', () => {
    for (const [w, h] of [[1, 1], [3, 2], [4, 4]] as const) {
      const g = build((k) => scaffold(k, w, h)).geometry();
      g.computeBoundingBox();
      expect(g.boundingBox!.max.x).toBeLessThan(w / 2 + 0.1);
      expect(g.boundingBox!.max.y).toBeCloseTo(1, 1);
    }
  });
});
