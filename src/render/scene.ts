import * as THREE from 'three';
import { CONFIG } from '../sim/config';
import {
  EV_DESTROYED,
  EV_FIRED,
  EVENT_STRIDE,
  FLAG_ALIVE,
  FLAG_TEAM,
  U_FLAGS,
  U_HULL,
  U_TURRET,
  U_X,
  U_Y,
  UNIT_STRIDE,
} from '../sim/world';
import { TICK_MS } from '../sim/protocol';

/**
 * 3D view for the stress test. Each tank part (hull, turret, barrel) is one
 * InstancedMesh, so every tank on the map costs the same three draw calls in
 * total; shells, muzzle flashes and explosions are instanced the same way.
 * Placeholder shapes only; detailed models arrive in the art phase (Phase 6).
 *
 * The rules use whole numbers; drawing converts them to decimals and smooths
 * motion between rules updates. Nothing here feeds back into the rules.
 */

const SUB = 1024; // sub-tiles per tile
/** Most tanks the stress test can show (matches the ?units= limit). */
export const MAX_UNITS = 2000;
const ANGLE_TO_RAD = (2 * Math.PI) / 4096;
const TEAM_COLOURS = [new THREE.Color(0xe0a43a), new THREE.Color(0x4f8fd8)];

const HULL_TOP = 0.65;
const TURRET_Y = HULL_TOP + 0.17;
const RECOIL_MS = 220;
const RECOIL_DIST = 0.28;
const FLASH_MS = 90;
const BLAST_MS = 650;

interface Shell {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  start: number;
  dur: number;
}

interface Burst {
  x: number;
  y: number;
  z: number;
  start: number;
}

export interface SceneStats {
  calls: number;
  triangles: number;
  /** Rough GPU memory for buffers, textures and the drawing surface, in MB. */
  gpuEstimateMB: number;
}

export class BattleScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sun: THREE.DirectionalLight;
  private readonly hulls: THREE.InstancedMesh;
  private readonly turrets: THREE.InstancedMesh;
  private readonly barrels: THREE.InstancedMesh;
  private readonly shells: THREE.InstancedMesh;
  private readonly flashes: THREE.InstancedMesh;
  private readonly blasts: THREE.InstancedMesh;
  private readonly casters: THREE.Object3D[] = [];
  private readonly lastFire = new Float64Array(MAX_UNITS).fill(-1e9);
  private shellList: Shell[] = [];
  private flashList: Burst[] = [];
  private blastList: Burst[] = [];
  private width = 1;
  private height = 1;
  private pixelScale = 2;
  private shadows = true;
  private readonly tmp = new THREE.Matrix4();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0x1c1f1a);
    const tiles = CONFIG.map.tiles;

    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 600);
    this.camera.position.set(tiles / 2, 112, tiles / 2 + 96);
    this.camera.lookAt(tiles / 2, 0, tiles / 2 + 4);

    this.scene.add(new THREE.HemisphereLight(0xdfe8d8, 0x2a2f24, 1.5));
    this.sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
    this.sun.position.set(tiles / 2 + 40, 90, tiles / 2 - 30);
    this.sun.target.position.set(tiles / 2, 0, tiles / 2);
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -tiles * 0.75;
    cam.right = tiles * 0.75;
    cam.top = tiles * 0.75;
    cam.bottom = -tiles * 0.75;
    cam.near = 1;
    cam.far = 250;
    this.sun.shadow.bias = -0.0015;
    this.scene.add(this.sun, this.sun.target);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(tiles, tiles, 1, 1),
      new THREE.MeshLambertMaterial({ color: 0x4a5a3c }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(tiles / 2, 0, tiles / 2);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(tiles, tiles / 8, 0x5e6e4e, 0x55644a);
    grid.position.set(tiles / 2, 0.02, tiles / 2);
    this.scene.add(grid);

    this.addSpawnPads();
    this.addRocks();

    // Tank parts. Geometry faces +x; per-instance colour tints by team.
    const hullGeo = new THREE.BoxGeometry(1.6, 0.55, 1.1).translate(0, HULL_TOP - 0.275, 0);
    const turretGeo = new THREE.BoxGeometry(0.8, 0.34, 0.72).translate(-0.05, TURRET_Y, 0);
    const barrelGeo = new THREE.BoxGeometry(0.95, 0.12, 0.12).translate(0.3 + 0.475, TURRET_Y + 0.03, 0);
    this.hulls = this.instanced(hullGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX_UNITS, true);
    this.turrets = this.instanced(turretGeo, new THREE.MeshLambertMaterial({ color: 0xd8d8d8 }), MAX_UNITS, true);
    this.barrels = this.instanced(barrelGeo, new THREE.MeshLambertMaterial({ color: 0x8a8a8a }), MAX_UNITS, true);

    this.shells = this.instanced(
      new THREE.BoxGeometry(0.34, 0.1, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xfff2b0 }),
      1024,
      false,
    );
    this.flashes = this.instanced(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd27a }),
      512,
      false,
    );
    this.blasts = this.instanced(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0xff7a2a }),
      256,
      false,
    );
    this.setShadows(true);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelScale));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    // Shift the picture left so the map sits beside the control panel on the right.
    this.camera.filmOffset = this.width > 900 ? (this.camera.getFilmWidth() * 80) / this.width : 0;
    this.camera.updateProjectionMatrix();
  }

  /** 3D resolution scale (pixels per screen point), capped at the screen's own. */
  setPixelScale(scale: number): void {
    this.pixelScale = scale;
    this.resize(this.width, this.height);
  }

  setShadows(on: boolean): void {
    this.shadows = on;
    this.renderer.shadowMap.enabled = on;
    this.sun.castShadow = on;
    for (const o of this.casters) o.castShadow = on;
    // Materials must be rebuilt when shadows switch on or off.
    this.scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => (m.needsUpdate = true));
      else if (mat) mat.needsUpdate = true;
    });
  }

  /** Starts effects for rules events (shots, destroyed tanks) that just arrived. */
  addEvents(events: Int32Array, now: number): void {
    for (let e = 0; e < events.length; e += EVENT_STRIDE) {
      const type = events[e]!;
      if (type === EV_FIRED) {
        const unit = events[e + 1]!;
        const sx = events[e + 2]! / SUB;
        const sy = events[e + 3]! / SUB;
        if (unit < this.lastFire.length) this.lastFire[unit] = now;
        this.shellList.push({ sx, sy, ex: events[e + 4]! / SUB, ey: events[e + 5]! / SUB, start: now, dur: events[e + 6]! * TICK_MS });
        this.flashList.push({ x: sx, y: sy, z: TURRET_Y + 0.03, start: now });
      } else if (type === EV_DESTROYED) {
        this.blastList.push({ x: events[e + 2]! / SUB, y: events[e + 3]! / SUB, z: 0.6, start: now });
      }
    }
  }

  /**
   * Places tanks between two rules snapshots. t runs 0..1 through the current
   * update; `count` is the number of units in each snapshot.
   */
  updateUnits(prev: Int32Array, next: Int32Array, count: number, t: number, now: number): void {
    count = Math.min(count, MAX_UNITS);
    const samePrev = prev.length === next.length;
    const h = this.hulls.instanceMatrix.array as Float32Array;
    const tu = this.turrets.instanceMatrix.array as Float32Array;
    const b = this.barrels.instanceMatrix.array as Float32Array;
    const hc = this.hulls.instanceColor!.array as Float32Array;
    const tc = this.turrets.instanceColor!.array as Float32Array;
    const bc = this.barrels.instanceColor!.array as Float32Array;
    let k = 0;
    for (let i = 0; i < count; i++) {
      const o = i * UNIT_STRIDE;
      const flags = next[o + U_FLAGS]!;
      if (!(flags & FLAG_ALIVE)) continue;
      // Don't slide a tank that just came back from its old spot.
      const smooth = samePrev && (prev[o + U_FLAGS]! & FLAG_ALIVE) !== 0;
      const nx = next[o + U_X]! / SUB;
      const ny = next[o + U_Y]! / SUB;
      const x = smooth ? lerp(prev[o + U_X]! / SUB, nx, t) : nx;
      const y = smooth ? lerp(prev[o + U_Y]! / SUB, ny, t) : ny;
      const hull = smooth ? lerpAngle(prev[o + U_HULL]!, next[o + U_HULL]!, t) : next[o + U_HULL]!;
      const turret = smooth ? lerpAngle(prev[o + U_TURRET]!, next[o + U_TURRET]!, t) : next[o + U_TURRET]!;
      const ha = hull * ANGLE_TO_RAD;
      const ta = turret * ANGLE_TO_RAD;
      const tcos = Math.cos(ta);
      const tsin = Math.sin(ta);
      writeYaw(h, k, Math.cos(ha), Math.sin(ha), x, 0, y);
      writeYaw(tu, k, tcos, tsin, x, 0, y);
      const age = now - this.lastFire[i]!;
      const recoil = age < RECOIL_MS ? RECOIL_DIST * (1 - age / RECOIL_MS) : 0;
      writeYaw(b, k, tcos, tsin, x - tcos * recoil, 0, y - tsin * recoil);
      const col = TEAM_COLOURS[flags & FLAG_TEAM ? 1 : 0]!;
      for (const arr of [hc, tc, bc]) {
        arr[k * 3] = col.r;
        arr[k * 3 + 1] = col.g;
        arr[k * 3 + 2] = col.b;
      }
      k++;
    }
    for (const m of [this.hulls, this.turrets, this.barrels]) {
      m.count = k;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
    this.updateEffects(now);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  stats(): SceneStats {
    const info = this.renderer.info;
    const ratio = this.renderer.getPixelRatio();
    // Colour + depth for the drawing surface, plus a second colour buffer for display.
    let bytes = this.width * ratio * this.height * ratio * 12;
    if (this.shadows) bytes += this.sun.shadow.mapSize.x * this.sun.shadow.mapSize.y * 4;
    this.scene.traverse((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (g) for (const a of Object.values(g.attributes)) bytes += (a.array as ArrayLike<number> & { byteLength: number }).byteLength;
      if (o instanceof THREE.InstancedMesh) {
        bytes += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength ?? 0);
      }
    });
    return { calls: info.render.calls, triangles: info.render.triangles, gpuEstimateMB: bytes / (1024 * 1024) };
  }

  /** Clears effects, for a restart. */
  reset(): void {
    this.shellList = [];
    this.flashList = [];
    this.blastList = [];
    this.lastFire.fill(-1e9);
  }

  private updateEffects(now: number): void {
    const ms = this.shells.instanceMatrix.array as Float32Array;
    this.shellList = this.shellList.filter((s) => now - s.start < s.dur);
    let k = 0;
    for (const s of this.shellList) {
      if (k >= this.shells.instanceMatrix.count) break;
      const p = Math.max(0, (now - s.start) / s.dur);
      const dx = s.ex - s.sx;
      const dy = s.ey - s.sy;
      const len = Math.hypot(dx, dy) || 1;
      const z = lerp(TURRET_Y + 0.03, 0.45, p) + Math.sin(p * Math.PI) * 0.4;
      writeYaw(ms, k, dx / len, dy / len, lerp(s.sx, s.ex, p), z, lerp(s.sy, s.ey, p));
      k++;
    }
    this.shells.count = k;
    this.shells.instanceMatrix.needsUpdate = true;

    this.flashList = this.flashList.filter((f) => now - f.start < FLASH_MS);
    this.drawBursts(this.flashes, this.flashList, now, FLASH_MS, (p) => 1.2 - p * 0.8);
    this.blastList = this.blastList.filter((f) => now - f.start < BLAST_MS);
    this.drawBursts(this.blasts, this.blastList, now, BLAST_MS, (p) => (p < 0.3 ? 0.4 + p * 5 : 1.9 * (1 - (p - 0.3) / 0.7)));
  }

  private drawBursts(mesh: THREE.InstancedMesh, list: Burst[], now: number, life: number, size: (p: number) => number): void {
    let k = 0;
    for (const f of list) {
      if (k >= mesh.instanceMatrix.count) break;
      const s = Math.max(0.01, size((now - f.start) / life));
      this.tmp.makeScale(s, s, s).setPosition(f.x, f.z, f.y);
      this.tmp.toArray(mesh.instanceMatrix.array as Float32Array, k * 16);
      k++;
    }
    mesh.count = k;
    mesh.instanceMatrix.needsUpdate = true;
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number, shadow: boolean): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, capacity));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (shadow) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.casters.push(mesh);
    }
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  private addRocks(): void {
    const rocks = CONFIG.map.rocks;
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshLambertMaterial({ color: 0x7d7a70 }),
      rocks.length,
    );
    rocks.forEach(([x, y, w, h], i) => {
      const height = 1.4 + ((i * 7) % 5) * 0.35;
      this.tmp.makeScale(w, height, h).setPosition(x + w / 2, 0, y + h / 2);
      mesh.setMatrixAt(i, this.tmp);
    });
    mesh.receiveShadow = true;
    this.casters.push(mesh);
    this.scene.add(mesh);
  }

  private addSpawnPads(): void {
    CONFIG.map.spawns.forEach(([x, y, w, h], team) => {
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: TEAM_COLOURS[team]!, transparent: true, opacity: 0.12, depthWrite: false }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(x + w / 2, 0.03, y + h / 2);
      this.scene.add(pad);
    });
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Blends two rules angles (0..4095) the short way round. */
function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) & 4095;
  if (d >= 2048) d -= 4096;
  return a + d * t;
}

/**
 * Writes a turn about the vertical axis plus a move into instance slot k.
 * The rules' +x maps to world +x and the rules' +y to world +z, so a facing of
 * (cos, sin) on the map becomes local +x pointing along (cos, 0, sin).
 */
function writeYaw(arr: Float32Array, k: number, c: number, s: number, x: number, y: number, z: number): void {
  const o = k * 16;
  arr[o] = c;
  arr[o + 1] = 0;
  arr[o + 2] = s;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = 1;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = -s;
  arr[o + 9] = 0;
  arr[o + 10] = c;
  arr[o + 11] = 0;
  arr[o + 12] = x;
  arr[o + 13] = y;
  arr[o + 14] = z;
  arr[o + 15] = 1;
}
