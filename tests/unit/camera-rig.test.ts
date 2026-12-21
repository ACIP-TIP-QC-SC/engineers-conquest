import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../../src/render/camera-rig';

function rig() {
  const r = new CameraRig(new THREE.PerspectiveCamera(), { tiles: 128 });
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
});
