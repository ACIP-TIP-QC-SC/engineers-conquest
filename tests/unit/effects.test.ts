import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Blasts } from '../../src/render/blasts';
import { Effects, FILM_BLAST, MAX_PUFFS } from '../../src/render/effects';
import { gearOf, Kit } from '../../src/render/kit';
import { UNIT_MODELS } from '../../src/render/models/units';

const make = (): { fx: Effects; blasts: Blasts; meshes: THREE.Mesh[] } => {
  const scene = new THREE.Scene();
  const fx = new Effects(scene, () => 0);
  return { fx, blasts: new Blasts(fx, () => 0), meshes: scene.children as THREE.Mesh[] };
};
const values = (m: THREE.Mesh): Float32Array => (m.geometry.getAttribute('aFrom') as THREE.InterleavedBufferAttribute).data.array as Float32Array;

describe('moving pictures', () => {
  it('wait for their sheet, then play and are over', () => {
    const { fx, meshes } = make();
    const films = meshes[1]!;
    const play = (start: number): void => fx.play({ look: FILM_BLAST, x: 1, y: 0, z: 1, size: 2, start, life: 800 });
    play(1000);
    fx.draw(1000);
    expect(films.visible).toBe(false);
    fx.filmReady = true;
    play(1000);
    fx.draw(1000);
    expect(films.visible).toBe(true);
    const v = (films.geometry.getAttribute('aAt') as THREE.InterleavedBufferAttribute).data.array as Float32Array;
    expect([...v.slice(0, 16)].every(Number.isFinite)).toBe(true);
    fx.draw(1900);
    expect(films.visible).toBe(false);
  });
});

describe('fire, smoke and marks', () => {
  it('shows puffs until the last is over, then draws nothing', () => {
    const { fx, blasts, meshes } = make();
    const puffs = meshes[2]!;
    fx.draw(5000);
    expect(puffs.visible).toBe(false);
    blasts.explode(10, 0.5, 10, 1, 5000);
    fx.draw(5000);
    expect(puffs.visible).toBe(true);
    expect(fx.counts[0]).toBeGreaterThan(15);
    expect(fx.counts[1]).toBe(1); // the scorch mark
    fx.draw(9000);
    expect(puffs.visible).toBe(false);
    fx.draw(9100);
    expect(fx.counts[0]).toBe(0);
    expect(meshes[0]!.visible).toBe(true);
    fx.draw(60_000);
    expect(meshes[0]!.visible).toBe(false);
  });

  it('keeps to its limit in the largest battle, and sends only what is new', () => {
    const { fx, blasts, meshes } = make();
    const buffer = (meshes[2]!.geometry.getAttribute('aFrom') as THREE.InterleavedBufferAttribute).data as THREE.InstancedInterleavedBuffer;
    for (let k = 0; k < 200; k++) blasts.explode(k, 0.5, 3, 2, 1000);
    fx.draw(1000);
    expect(fx.counts[0]).toBe(MAX_PUFFS);
    blasts.ping(1, 1, 1, 1010);
    fx.draw(1010);
    const sent = buffer.updateRanges.reduce((n, r) => n + r.count, 0);
    expect(sent).toBeGreaterThan(0);
    expect(sent).toBeLessThan(buffer.stride * 10);
  });

  it('gives every puff proper numbers and a time to live', () => {
    const { fx, blasts, meshes } = make();
    blasts.muzzle(1, 1, 1, 0, 0, 1.5, 100);
    blasts.collapse(5, 5, 4, 3, 100);
    blasts.collapse(5, 5, 1, 1, 100);
    blasts.flak(1, 3, 1, 100);
    blasts.acid(1, 0, 1, 1, 100);
    blasts.fallen(2, 2, 100);
    blasts.burn(2, 1, 2, 1, 100);
    blasts.smoke(2, 1, 2, 1, 1, 100);
    blasts.dust(2, 2, 1, 100);
    blasts.crackle(2, 1, 2, 100);
    blasts.spurt([1, 1, 1], [4, 0, 4], 1, 100, 400, new THREE.Color(0xffffff));
    fx.draw(100);
    const v = values(meshes[2]!);
    const stride = v.length / MAX_PUFFS;
    for (let k = 0; k < fx.counts[0]; k++) {
      for (let q = 0; q < stride; q++) expect(Number.isFinite(v[k * stride + q])).toBe(true);
      expect(v[k * stride + 7]).toBeGreaterThan(0.05);
      expect(v[k * stride + 7]).toBeLessThan(5);
    }
  });

  it('makes fewer puffs with Detail: Simple', () => {
    const [full, few] = [false, true].map((simple) => {
      const { fx, blasts } = make();
      blasts.few = simple;
      blasts.collapse(5, 5, 4, 4, 100);
      return fx.counts[0];
    });
    expect(few!).toBeLessThan(full! * 0.6);
  });

  it('knows treads from tyres, and that mechs leave neither', () => {
    const gear = (id: string): ReturnType<typeof gearOf> => {
      const k = new Kit();
      UNIT_MODELS[id]!.base(k);
      return gearOf(k.geometry());
    };
    expect(gear('strider')).toBeNull();
    expect(gear('dumpHauler')!.tracked).toBe(false);
    const tank = gear('stormcoilTank')!;
    expect(tank.tracked).toBe(true);
    expect(tank.wide).toBeGreaterThan(0.8);
    expect(tank.wide).toBeLessThan(2);
  });
});
