import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BEYOND, Heights, PLATEAU_HEIGHT } from '../../src/render/landscape';
import { buildGround } from '../../src/sim/terrain';
import { makeRoom } from '../../src/render/scene';
import { CameraRig } from '../../src/render/camera-rig';

function rig() {
  const r = new CameraRig(new THREE.PerspectiveCamera(), { width: 128, height: 128 });
  r.resize(1180, 820);
  r.jumpTo(64, 64, 72);
  return r;
}

describe('camera rig', () => {
  it('the screen centre looks at the focus point', () => {
    const r = rig();
    const g = r.screenToGround(590, 410)!;
    expect(g.x).toBeCloseTo(64, 4);
    expect(g.z).toBeCloseTo(64, 4);
  });

  it('project is the inverse of screenToGround', () => {
    const r = rig();
    const g = r.screenToGround(300, 600)!;
    const out = [0, 0, 0];
    r.project(g.x, 0, g.z, out);
    expect(out[0]).toBeCloseTo(300, 3);
    expect(out[1]).toBeCloseTo(600, 3);
    expect(out[2]).toBe(1);
  });

  it('panning keeps the ground under the fingers', () => {
    const r = rig();
    const before = r.screenToGround(400, 300)!;
    r.pan(450, 380, 50, 80, 1);
    const after = r.screenToGround(450, 380)!;
    expect(after.x).toBeCloseTo(before.x, 4);
    expect(after.z).toBeCloseTo(before.z, 4);
  });

  it('pinching zooms about the fingers, keeping that ground in place', () => {
    const r = rig();
    const before = r.screenToGround(800, 250)!;
    r.pan(800, 250, 0, 0, 1.5);
    expect(r.distance).toBeCloseTo(48, 4);
    const after = r.screenToGround(800, 250)!;
    expect(after.x).toBeCloseTo(before.x, 4);
    expect(after.z).toBeCloseTo(before.z, 4);
  });

  it('zoom stops at the closest and widest limits', () => {
    const r = rig();
    r.zoomAt(590, 410, 100);
    expect(r.distance).toBe(r.options.minDistance);
    r.zoomAt(590, 410, 0.001);
    expect(r.distance).toBe(r.options.maxDistance);
  });

  it('the view centre stays over the map', () => {
    const r = rig();
    for (let i = 0; i < 50; i++) r.pan(590, 410, 400, 400, 1);
    expect(r.focusX).toBe(0);
    expect(r.focusZ).toBe(0);
    for (let i = 0; i < 50; i++) r.pan(590, 410, -400, -400, 1);
    expect(r.focusX).toBe(128);
    expect(r.focusZ).toBe(128);
  });

  it('the View size button steps close, normal, wide and glides there', () => {
    const r = rig();
    expect(r.viewSize).toBe('normal');
    expect(r.nextViewSize()).toBe('wide');
    for (let i = 0; i < 200 && r.gliding; i++) r.update(16);
    expect(r.gliding).toBe(false);
    expect(r.distance).toBe(140);
    expect(r.nextViewSize()).toBe('close');
  });

  it('a finger pan stops a glide', () => {
    const r = rig();
    r.glideTo(10, 10);
    r.update(16);
    r.pan(500, 400, 10, 0, 1);
    expect(r.gliding).toBe(false);
  });

  it('keeps to a map that is wider than high', () => {
    const r = rig();
    r.setBounds(200, 100);
    r.jumpTo(500, 500);
    expect([r.focusX, r.focusZ]).toEqual([200, 100]);
  });
});

describe('raised ground on screen', () => {
  // A plateau from x 40 on, with a ramp up to it from x 33 (its top) back to 26.
  const ground = buildGround({
    width: 128,
    height: 128,
    plateaus: [
      [
        [40, 0],
        [128, 0],
        [128, 128],
        [40, 128],
      ],
    ],
    ramps: [[33, 60, 7, 12, 'E']],
  });
  const heights = new Heights(ground);
  const at = (x: number, z: number): number => heights.at(x, z);

  it('is flat on both levels, and rises evenly along a ramp', () => {
    expect(at(20.5, 66.5)).toBe(0);
    expect(at(60.5, 66.5)).toBe(PLATEAU_HEIGHT);
    expect(at(36.5, 66.5)).toBeCloseTo(PLATEAU_HEIGHT / 2);
    for (let x = 33; x < 40; x += 0.25) expect(at(x + 0.25, 66.5)).toBeGreaterThan(at(x, 66.5));
    // Steep, and one tile wide, at a cliff.
    expect(at(40, 20.5)).toBe(0);
    expect(at(41, 20.5)).toBe(PLATEAU_HEIGHT);
  });

  it('the drawn ground covers the whole map and what lies beyond its edge once, facing up, with far fewer triangles than two a tile', () => {
    for (const flat of [true, false]) {
      const g = heights.geometry(flat);
      const p = g.getAttribute('position');
      const index = g.getIndex()!;
      let area = 0;
      for (let k = 0; k < index.count; k += 3) {
        const [a, b, c] = [index.getX(k), index.getX(k + 1), index.getX(k + 2)] as const;
        const part = ((p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))) / 2;
        expect(part).toBeGreaterThanOrEqual(0);
        area += part;
      }
      // The fog lies on the map only.
      expect(area).toBe((128 + (flat ? 0 : 2 * BEYOND)) ** 2);
      expect(index.count / 3).toBeLessThan(128 * 128);
    }
  });

  it('a tap lands on the ground it is seen to hit: high, low and on the ramp', () => {
    const r = rig();
    const out = [0, 0, 0];
    for (const [x, z] of [
      [70.5, 70.5],
      [58.5, 40.5],
      [36.5, 66.5],
      [30.5, 61.5],
    ] as const) {
      r.jumpTo(x + 3, z - 5);
      r.project(x, at(x, z), z, out);
      const hit = r.screenToTerrain(out[0]!, out[1]!, at, PLATEAU_HEIGHT)!;
      expect(hit.x).toBeCloseTo(x, 1);
      expect(hit.z).toBeCloseTo(z, 1);
    }
  });

  it('centres a spot on a plateau in the middle of the view', () => {
    const r = rig();
    const out = [0, 0, 0];
    r.jumpTo(70, r.centreFor(70, PLATEAU_HEIGHT));
    r.project(70, PLATEAU_HEIGHT, 70, out);
    expect(out[0]).toBeCloseTo(r.viewWidth / 2, 0);
    expect(out[1]).toBeCloseTo(r.viewHeight / 2, 0);
  });
});

describe('drawing any number of buildings', () => {
  it('a mesh grows when more buildings stand than it has room for, and otherwise keeps its buffers', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 256);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    const first = mesh.instanceMatrix;
    makeRoom(mesh, 256);
    expect(mesh.instanceMatrix).toBe(first);
    makeRoom(mesh, 257);
    expect(mesh.instanceMatrix.count).toBe(512);
    expect(mesh.instanceColor!.count).toBe(512);
    makeRoom(mesh, 2000);
    expect(mesh.instanceMatrix.count).toBe(2000);
  });
});
