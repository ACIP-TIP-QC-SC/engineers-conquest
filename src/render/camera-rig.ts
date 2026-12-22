import * as THREE from 'three';

/**
 * The battle camera: looks at a point on the ground from a fixed tilt, at a
 * distance set by zoom. Pans and pinches are anchored, so the ground under the
 * fingers stays under the fingers. Distances are in tiles (one 3D unit each).
 *
 * World x is 3D x and world y is 3D z; the ground is the plane y = 0.
 */

export const VIEW_SIZES = ['close', 'normal', 'wide'] as const;
export type ViewSize = (typeof VIEW_SIZES)[number];

export interface RigOptions {
  /** Size of the map in tiles. */
  width: number;
  height: number;
  /** Degrees below the horizon. */
  pitch: number;
  fov: number;
  distances: Record<ViewSize, number>;
  minDistance: number;
  maxDistance: number;
}

export const DEFAULT_RIG: Omit<RigOptions, 'width' | 'height'> = {
  pitch: 52,
  fov: 40,
  distances: { close: 38, normal: 72, wide: 140 },
  minDistance: 24,
  maxDistance: 160,
};

export interface GroundPoint {
  x: number;
  z: number;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly options: RigOptions;
  /** Ground point at the centre of the view. */
  focusX: number;
  focusZ: number;
  distance: number;
  private width = 1;
  private height = 1;
  private target: { x: number; z: number; d: number } | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(camera: THREE.PerspectiveCamera, options: Partial<RigOptions> & { width: number; height: number }) {
    this.camera = camera;
    this.options = { ...DEFAULT_RIG, ...options };
    this.camera.fov = this.options.fov;
    this.focusX = this.options.width / 2;
    this.focusZ = this.options.height / 2;
    this.distance = this.options.distances.wide;
    this.apply();
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.apply();
  }

  /** The named view closest to the current zoom. */
  get viewSize(): ViewSize {
    let best: ViewSize = 'normal';
    let bestErr = Infinity;
    for (const v of VIEW_SIZES) {
      const err = Math.abs(Math.log(this.distance / this.options.distances[v]));
      if (err < bestErr) {
        bestErr = err;
        best = v;
      }
    }
    return best;
  }

  /** Steps close → normal → wide → close, gliding there over the next frames. */
  nextViewSize(): ViewSize {
    const i = VIEW_SIZES.indexOf(this.viewSize);
    const next = VIEW_SIZES[(i + 1) % VIEW_SIZES.length]!;
    this.glideTo(this.focusX, this.focusZ, this.options.distances[next]);
    return next;
  }

  /** Glides the view centre to a ground spot (for Home, groups and alerts). */
  glideTo(x: number, z: number, distance = this.distance): void {
    this.target = { x, z, d: this.clampDistance(distance) };
  }

  /** Jumps at once, without gliding. */
  jumpTo(x: number, z: number, distance = this.distance): void {
    this.target = null;
    this.focusX = x;
    this.focusZ = z;
    this.distance = this.clampDistance(distance);
    this.clampFocus();
    this.apply();
  }

  get gliding(): boolean {
    return this.target !== null;
  }

  /** Advances a glide; dt in milliseconds. */
  update(dt: number): void {
    const t = this.target;
    if (!t) return;
    const k = 1 - Math.exp(-dt / 90);
    this.focusX += (t.x - this.focusX) * k;
    this.focusZ += (t.z - this.focusZ) * k;
    this.distance += (t.d - this.distance) * k;
    if (Math.abs(t.x - this.focusX) < 0.02 && Math.abs(t.z - this.focusZ) < 0.02 && Math.abs(t.d - this.distance) < 0.02) {
      this.focusX = t.x;
      this.focusZ = t.z;
      this.distance = t.d;
      this.target = null;
    }
    this.clampFocus();
    this.apply();
  }

  /**
   * Finger camera move (from the gesture recognizer): the ground that was under
   * (x - dx, y - dy) moves under (x, y), then the view zooms by `scale` about (x, y).
   */
  pan(x: number, y: number, dx: number, dy: number, scale: number): void {
    this.target = null;
    if (dx !== 0 || dy !== 0) {
      const a = this.screenToGround(x - dx, y - dy);
      const b = this.screenToGround(x, y);
      if (a && b) {
        this.focusX += a.x - b.x;
        this.focusZ += a.z - b.z;
        this.clampFocus();
        this.apply();
      }
    }
    if (scale !== 1) this.zoomAt(x, y, scale);
  }

  /** Zooms by `scale` (above 1 = closer) keeping the ground under (x, y) in place. */
  zoomAt(x: number, y: number, scale: number): void {
    this.target = null;
    const before = this.screenToGround(x, y);
    this.distance = this.clampDistance(this.distance / scale);
    this.apply();
    const after = this.screenToGround(x, y);
    if (before && after) {
      this.focusX += before.x - after.x;
      this.focusZ += before.z - after.z;
    }
    this.clampFocus();
    this.apply();
  }

  /** The ground spot under a screen point (CSS points from the canvas corner), or null above the horizon. */
  screenToGround(x: number, y: number): GroundPoint | null {
    this.ndc.set((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const p = this.ray.ray.intersectPlane(this.plane, this.hit);
    return p ? { x: p.x, z: p.z } : null;
  }

  /** The size of the map (tiles); the view's centre stays over it. */
  setBounds(width: number, height: number): void {
    this.options.width = width;
    this.options.height = height;
    this.clampFocus();
    this.apply();
  }

  /**
   * The spot on uneven ground under a screen point: the first place along the
   * line of sight where it meets the ground, whose height `heightAt` gives (0 to `top`).
   */
  screenToTerrain(x: number, y: number, heightAt: (x: number, z: number) => number, top: number): GroundPoint | null {
    const flat = this.screenToGround(x, y);
    if (!flat) return null;
    const { origin, direction } = this.ray.ray;
    const from = Math.max(0, (top - origin.y) / direction.y);
    const to = -origin.y / direction.y;
    const under = (t: number): boolean => origin.y + direction.y * t <= heightAt(origin.x + direction.x * t, origin.z + direction.z * t);
    const steps = Math.max(1, Math.ceil((to - from) / 0.1));
    let a = from;
    for (let k = 1; k <= steps; k++) {
      const b = from + ((to - from) * k) / steps;
      if (under(b)) {
        let lo = a;
        let hi = b;
        for (let n = 0; n < 8; n++) {
          const mid = (lo + hi) / 2;
          if (under(mid)) hi = mid;
          else lo = mid;
        }
        return { x: origin.x + direction.x * hi, z: origin.z + direction.z * hi };
      }
      a = b;
    }
    return flat;
  }

  /** Where the view's centre must be to have a spot `height` above the map's low ground in the middle: a little farther up the map. */
  centreFor(z: number, height: number): number {
    return z - height / Math.tan((this.options.pitch * Math.PI) / 180);
  }

  /** Screen point of a 3D spot; `out` gets [x, y, inFront ? 1 : 0]. */
  project(x: number, height: number, z: number, out: Float64Array | number[]): void {
    this.v.set(x, height, z).project(this.camera);
    out[0] = ((this.v.x + 1) / 2) * this.width;
    out[1] = ((1 - this.v.y) / 2) * this.height;
    out[2] = this.v.z < 1 ? 1 : 0;
  }

  get viewWidth(): number {
    return this.width;
  }

  get viewHeight(): number {
    return this.height;
  }

  private clampDistance(d: number): number {
    return Math.min(this.options.maxDistance, Math.max(this.options.minDistance, d));
  }

  /** Keeps the view centre over the map. */
  private clampFocus(): void {
    this.focusX = Math.min(this.options.width, Math.max(0, this.focusX));
    this.focusZ = Math.min(this.options.height, Math.max(0, this.focusZ));
  }

  private apply(): void {
    const pitch = (this.options.pitch * Math.PI) / 180;
    this.camera.position.set(
      this.focusX,
      Math.sin(pitch) * this.distance,
      this.focusZ + Math.cos(pitch) * this.distance,
    );
    this.camera.lookAt(this.focusX, 0, this.focusZ);
    this.camera.near = Math.max(0.5, this.distance * 0.2);
    this.camera.far = this.distance * 4 + 200;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
}
