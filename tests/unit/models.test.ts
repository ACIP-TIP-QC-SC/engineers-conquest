import { describe, expect, it } from 'vitest';
import { Kit, stacked } from '../../src/render/kit';
import { BUILDING_MODELS, scaffold } from '../../src/render/models/buildings';
import { UNIT_MODELS } from '../../src/render/models/units';
import { BUILDINGS, UNITS } from '../../src/sim/catalog';

const parts = (id: string): ((k: Kit) => void)[] => [UNIT_MODELS[id]!.base, UNIT_MODELS[id]!.top].filter((p) => p !== undefined);
/** Level 0 is for a close look, 1 for the usual view, 2 for far away and the largest battles, 3 for shadows and far crowds. */
type Level = 0 | 1 | 2 | 3;
const build = (make: (k: Kit) => void, level: Level = 0): Kit => {
  const k = new Kit(level);
  make(k);
  return k;
};

describe('unit models', () => {
  it('has a model for every unit, and none left over', () => {
    expect(Object.keys(UNIT_MODELS).sort()).toEqual(UNITS.map((u) => u.id).sort());
  });

  it.each(UNITS.map((u) => u.id))('%s is light enough for a battle of 1,000', (id) => {
    const [near, usual, far] = ([0, 1, 2] as const).map((level) => parts(id).reduce((n, p) => n + build(p, level).triangles, 0)) as [number, number, number];
    expect(near).toBeLessThan(7800);
    expect(usual).toBeLessThan(3400);
    // Walkers are few; soldiers and tanks come by the hundred.
    expect(far).toBeLessThan(['infantry', 'tank'].includes(UNITS.find((u) => u.id === id)!.look) ? 1250 : 1650);
    expect(usual).toBeLessThan(near * 0.75);
    expect(far).toBeLessThan(usual * 0.7);
  });

  it('has a barest version for shadows, about half as heavy for the soldiers who make up the crowds', () => {
    for (const { id, look } of UNITS) {
      const [far, barest] = ([2, 3] as const).map((level) => parts(id).reduce((n, p) => n + build(p, level).triangles, 0)) as [number, number];
      expect(barest, id).toBeGreaterThan(20);
      // Vehicles are plain boxes by level 2, with little left to take away.
      expect(barest, id).toBeLessThan(far * (look === 'infantry' ? 0.55 : 0.95));
    }
  });

  it('shares its corners, so the graphics chip works out each one once', () => {
    for (const { id } of UNITS) {
      const k = build(UNIT_MODELS[id]!.base, 2);
      const g = k.geometry();
      expect(g.index!.count, id).toBe(k.triangles * 3);
      expect(g.attributes.position!.count, id).toBeLessThan(k.triangles * 3 * 0.75);
      expect(Math.max(...(g.index!.array as Uint32Array)), id).toBe(g.attributes.position!.count - 1);
    }
  });

  it('keeps every level in one buffer, each in its own range', () => {
    const levels = ([0, 1, 2, 3] as const).map((level) => build(UNIT_MODELS[UNITS[0]!.id]!.base, level).geometry());
    const counts = levels.map((g) => g.index!.count);
    const { shape, ranges } = stacked(levels);
    expect(ranges.map(([, count]) => count)).toEqual(counts);
    expect(ranges.map(([start]) => start)).toEqual(counts.map((_, i) => counts.slice(0, i).reduce((a, b) => a + b, 0)));
    expect(shape.index!.count).toBe(counts.reduce((a, b) => a + b, 0));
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
    // Close by, as the usual view shows it, and from far away.
    const most = b.role === 'wall' ? [450, 180, 100] : b.role === 'fence' ? [500, 340, 170] : [11_500, 5600, 1700];
    for (const level of [0, 1, 2] as const) expect(build(base, level).triangles, `level ${level}`).toBeLessThan(most[level]!);
    if (arm) expect(build(arm).triangles).toBeLessThan(most[0]!);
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
