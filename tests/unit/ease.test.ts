import { describe, expect, it } from 'vitest';
import { Ease } from '../../src/render/ease';

describe('keeping the game smooth', () => {
  it('leaves everything as it is at 60 pictures a second, and in short dips', () => {
    const e = new Ease();
    for (let k = 0; k < 300; k++) expect(e.add(k % 10 < 2 ? 35 : 60, 400)).toBe(false);
    expect([e.steps, e.sharp]).toEqual([0, 1]);
  });

  it('draws fewer dots first, then simpler models, and goes no further', () => {
    const e = new Ease();
    const seen: string[] = [];
    for (let k = 0; k < 60; k++) if (e.add(40, 400)) seen.push(`${e.sharp} ${e.steps}`);
    expect(seen).toEqual(['0.86 0', '0.75 0', '0.75 1', '0.75 2']);
    for (let k = 0; k < 60; k++) e.add(60, 400);
    expect([e.steps, e.sharp]).toEqual([2, 0.75]);
    e.reset(true);
    expect([e.steps, e.sharp]).toEqual([0, 1]);
  });

  it('leaves the models alone when told to, or when only a little is missing', () => {
    const e = new Ease();
    for (let k = 0; k < 60; k++) e.add(40, 400, false);
    expect([e.steps, e.sharp]).toEqual([0, 0.75]);
    const f = new Ease();
    for (let k = 0; k < 60; k++) f.add(53, 400);
    expect([f.steps, f.sharp]).toEqual([0, 0.75]);
  });

  it('gives the dots back once the crowd is gone, not while it is there', () => {
    const e = new Ease();
    for (let k = 0; k < 3; k++) e.add(45, 400);
    expect(e.sharp).toBe(0.86);
    for (let k = 0; k < 30; k++) e.add(60, 390);
    expect(e.sharp).toBe(0.86);
    for (let k = 0; k < 8; k++) e.add(60, 120);
    expect(e.sharp).toBe(1);
  });
});
