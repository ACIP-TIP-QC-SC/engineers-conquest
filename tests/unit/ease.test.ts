import { describe, expect, it } from 'vitest';
import { Ease } from '../../src/render/ease';

describe('keeping the game smooth', () => {
  it('leaves everything as it is at 60 pictures a second, and in short dips', () => {
    const e = new Ease();
    for (let k = 0; k < 300; k++) expect(e.add(k % 10 < 3 ? 35 : 60)).toBe(false);
    expect(e.steps).toBe(0);
  });

  it('goes one level simpler when it stays slow, then one more, and no further', () => {
    const e = new Ease();
    const changes = Array.from({ length: 60 }, () => e.add(40)).filter(Boolean).length;
    expect(changes).toBe(2);
    expect(e.steps).toBe(2);
    for (let k = 0; k < 60; k++) e.add(60);
    expect(e.steps).toBe(2);
    e.reset(true);
    expect(e.steps).toBe(0);
  });
});
