import * as THREE from 'three';
import { CONFIG } from '../sim/config';
import { BUILDINGS, FACTIONS, MAP1, UNITS, type BuildingRole } from '../sim/catalog';
import {
  BS_OWNER,
  BS_PROGRESS,
  BS_STATE,
  BS_TX,
  BS_TY,
  BS_TYPE,
  BS_WORKING,
  BUILDING_STRIDE,
  FIELD_STRIDE,
} from '../sim/base';
import { B_DONE, B_PLANNED, B_RISING } from '../sim/placement';
import {
  EV_DESTROYED,
  EV_FIRED,
  EVENT_STRIDE,
  FLAG_ALIVE,
  FLAG_TEAM,
  FLAG_TYPE_SHIFT,
  U_FLAGS,
  U_HP,
  U_HULL,
  U_TURRET,
  U_X,
  U_Y,
  UNIT_STRIDE,
} from '../sim/world';
import { TICK_MS } from '../sim/protocol';
import { CameraRig } from './camera-rig';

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
const FACTION_COLOURS = FACTIONS.map((f) => new THREE.Color(f.colour));
const FACTION_TRIMS = FACTIONS.map((f) => new THREE.Color(f.trim));
const MAX_BUILDINGS = 256;
const PILES_PER_FIELD = 18;
/** Height of each kind of building (tiles). Placeholder shapes until Phase 6. */
const BUILDING_HEIGHT: Record<BuildingRole, number> = {
  hq: 2.6,
  power: 1.5,
  refinery: 1.8,
  quarry: 0.5,
  barracks: 1.3,
  factory: 2.0,
  radar: 1.2,
  defense: 1.0,
  lab: 2.2,
  wall: 1.0,
};

/** How tall a finished building of this role is drawn, in tiles. */
export function buildingHeight(role: BuildingRole): number {
  return BUILDING_HEIGHT[role];
}

/**
 * The see-through building shown while choosing where to place one. A wall
 * shows one block per segment in `cells` (x, y tile pairs), coloured by `fits`.
 */
export interface Ghost {
  type: number;
  tx: number;
  ty: number;
  ok: boolean;
  cells?: number[];
  fits?: boolean[];
}

/** The selected building's outline and, for a producer, its rally point (tiles). */
export interface BuildingMark {
  tx: number;
  ty: number;
  w: number;
  h: number;
  height: number;
  rallyX?: number;
  rallyZ?: number;
}

const GHOST_MAX = 32;
const GHOST_OK = new THREE.Color(0x6fe07a);
const GHOST_BAD = new THREE.Color(0xff5a4a);

const HULL_TOP = 0.65;
const TURRET_Y = HULL_TOP + 0.17;
const RECOIL_MS = 220;
const RECOIL_DIST = 0.28;
const FLASH_MS = 90;
const BLAST_MS = 650;
const MARKER_MS = 700;
const MAX_MARKERS = 64;
const BAR_W = 1.5;
const BAR_H = 0.2;
const BAR_Y = 1.7;

/** Colours of the ground marker left by an order. */
export const MARKER_COLOURS = {
  move: 0x6fe07a,
  attack: 0xff5a4a,
  force: 0xffc23a,
  guard: 0x5ac8ff,
  cancel: 0xd0d0d0,
} as const;
export type MarkerKind = keyof typeof MARKER_COLOURS;

interface Marker {
  x: number;
  z: number;
  colour: THREE.Color;
  start: number;
}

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
  readonly rig: CameraRig;
  /** Where each unit was last drawn (tiles), by unit number, for picking. */
  readonly drawX = new Float32Array(MAX_UNITS);
  readonly drawZ = new Float32Array(MAX_UNITS);
  /** Snapshot flags of each unit as last drawn (0 when not drawn). */
  readonly drawFlags = new Int32Array(MAX_UNITS);
  /** 1 for each selected unit; set by the controls. */
  readonly selected = new Uint8Array(MAX_UNITS);
  private drawnCount = 0;
  private readonly rings: THREE.InstancedMesh;
  private readonly barBacks: THREE.InstancedMesh;
  private readonly barFills: THREE.InstancedMesh;
  private readonly markers: THREE.InstancedMesh;
  private markerList: Marker[] = [];
  /** Stops waiting in Queue moves, shown until sent. Tiles. */
  private queueSpots: { x: number; z: number }[] = [];
  private readonly queueColour = new THREE.Color(MARKER_COLOURS.guard);
  private readonly billboard = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly col = new THREE.Color();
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
  private readonly quat = new THREE.Quaternion();
  private mapGroup = new THREE.Group();
  private readonly builders: THREE.InstancedMesh;
  private readonly hats: THREE.InstancedMesh;
  private readonly carriers: THREE.InstancedMesh;
  private readonly bins: THREE.InstancedMesh;
  private readonly bodies: THREE.InstancedMesh;
  private readonly roofs: THREE.InstancedMesh;
  private readonly stacks: THREE.InstancedMesh;
  private readonly plans: THREE.InstancedMesh;
  private readonly piles: THREE.InstancedMesh;
  private readonly ghostMesh: THREE.InstancedMesh;
  private readonly outline: THREE.LineSegments;
  private readonly rallyPole: THREE.Mesh;
  private readonly rallyLine: THREE.Line;
  /** Salvage field discs, built with the map. */
  private fieldDiscs: { x: number; z: number; r: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0x1c1f1a);
    const tiles = CONFIG.map.tiles;

    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 600);
    this.rig = new CameraRig(this.camera, { tiles });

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

    this.scene.add(this.mapGroup);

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

    // Selection rings lie flat under selected tanks; health bars face the camera.
    const ringGeo = new THREE.RingGeometry(1.05, 1.25, 32).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
    this.rings = this.instanced(ringGeo, overlay(0x7dff8a), MAX_UNITS, false);
    this.barBacks = this.instanced(new THREE.PlaneGeometry(1, 1), overlay(0x101010, 0.75), MAX_UNITS, false);
    // Fill grows from its left edge, so scaling x shortens it toward the left.
    this.barFills = this.instanced(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), overlay(0xffffff), MAX_UNITS, false, true);
    this.barBacks.renderOrder = 2;
    this.barFills.renderOrder = 3;
    const markerGeo = new THREE.RingGeometry(0.55, 0.85, 24).rotateX(-Math.PI / 2).translate(0, 0.06, 0);
    this.markers = this.instanced(markerGeo, overlay(0xffffff), MAX_MARKERS, false, true);

    // Builders: a small figure with a hard hat. Harvesters: a long chassis with a bin.
    this.builders = this.instanced(new THREE.BoxGeometry(0.5, 0.9, 0.5).translate(0, 0.45, 0), lambert(0xffffff), 512, true);
    this.hats = this.instanced(new THREE.CylinderGeometry(0.3, 0.34, 0.18, 10).translate(0, 1.0, 0), lambert(0xffffff), 512, true);
    this.carriers = this.instanced(new THREE.BoxGeometry(2.0, 0.55, 1.3).translate(0, 0.42, 0), lambert(0xffffff), 512, true);
    this.bins = this.instanced(new THREE.BoxGeometry(1.1, 0.55, 1.1).translate(-0.3, 0.95, 0), lambert(0xffffff), 512, true);

    // Buildings: a body, a roof in the faction's trim colour, and a chimney or mast for some.
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.bodies = this.instanced(box, lambert(0xffffff), MAX_BUILDINGS, true);
    this.roofs = this.instanced(box.clone(), lambert(0xffffff), MAX_BUILDINGS, true);
    this.stacks = this.instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 10).translate(0, 0.5, 0), lambert(0xffffff), MAX_BUILDINGS * 2, true);
    this.plans = this.instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.04, 0), overlay(0xffffff, 0.35), MAX_BUILDINGS, false, true);
    this.piles = this.instanced(new THREE.BoxGeometry(0.7, 0.45, 0.7).translate(0, 0.22, 0), lambert(0x6f6a62), 8 * PILES_PER_FIELD, true, false);
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
    this.ghostMesh = new THREE.InstancedMesh(box.clone(), ghostMat, GHOST_MAX);
    for (let k = 0; k < GHOST_MAX; k++) this.ghostMesh.setColorAt(k, GHOST_OK);
    this.ghostMesh.frustumCulled = false;
    this.ghostMesh.visible = false;
    this.ghostMesh.renderOrder = 4;
    this.scene.add(this.ghostMesh);

    // The selected building: a bright outline, and a flag on a line to its rally point.
    const lineMat = new THREE.LineBasicMaterial({ color: 0x7dff8a, depthTest: false, transparent: true });
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(box.clone()), lineMat);
    this.outline.renderOrder = 5;
    this.outline.visible = false;
    this.rallyPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6).translate(0, 1.1, 0),
      new THREE.MeshBasicMaterial({ color: 0x7dff8a }),
    );
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55).translate(0.45, 1.9, 0), new THREE.MeshBasicMaterial({ color: 0x7dff8a, side: THREE.DoubleSide }));
    this.rallyPole.add(flag);
    this.rallyPole.visible = false;
    this.rallyLine = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), lineMat);
    this.rallyLine.frustumCulled = false;
    this.rallyLine.renderOrder = 5;
    this.rallyLine.visible = false;
    this.scene.add(this.outline, this.rallyPole, this.rallyLine);

    this.setMap('test');
    this.setShadows(true);
  }

  /** Switches the ground between the tank test map and Map 1. */
  setMap(kind: 'test' | 'match'): void {
    this.scene.remove(this.mapGroup);
    this.mapGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const idx = this.casters.indexOf(o);
      if (idx >= 0) this.casters.splice(idx, 1);
    });
    this.mapGroup = new THREE.Group();
    this.scene.add(this.mapGroup);
    const tiles = CONFIG.map.tiles;
    const match = kind === 'match';
    this.scene.background = new THREE.Color(match ? 0x2a2e33 : 0x1c1f1a);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(tiles, tiles, 1, 1), lambert(match ? 0xc9d0d4 : 0x4a5a3c));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(tiles / 2, 0, tiles / 2);
    ground.receiveShadow = true;
    this.mapGroup.add(ground);
    const grid = match
      ? new THREE.GridHelper(tiles, tiles / 8, 0xb8bfc4, 0xbcc3c8)
      : new THREE.GridHelper(tiles, tiles / 8, 0x5e6e4e, 0x55644a);
    grid.position.set(tiles / 2, 0.02, tiles / 2);
    this.mapGroup.add(grid);
    this.fieldDiscs = [];
    if (match) {
      this.addCity();
      this.addForests();
      for (const f of MAP1.fields) {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(f.radius + 0.5, 28).rotateX(-Math.PI / 2), lambert(0x7d7466));
        disc.position.set(f.x + 0.5, 0.03, f.y + 0.5);
        disc.receiveShadow = true;
        this.mapGroup.add(disc);
        this.fieldDiscs.push({ x: f.x + 0.5, z: f.y + 0.5, r: f.radius });
      }
    } else {
      this.addSpawnPads();
      this.addRocks();
    }
    this.bodies.count = 0;
    this.roofs.count = 0;
    this.stacks.count = 0;
    this.plans.count = 0;
    this.piles.count = 0;
    this.setShadows(this.shadows);
  }

  /** Draws the buildings in a snapshot (BUILDING_STRIDE values each). */
  updateBuildings(buf: Int32Array): void {
    const body = this.bodies.instanceMatrix.array as Float32Array;
    const roof = this.roofs.instanceMatrix.array as Float32Array;
    const stack = this.stacks.instanceMatrix.array as Float32Array;
    const plan = this.plans.instanceMatrix.array as Float32Array;
    const bc = this.bodies.instanceColor!.array as Float32Array;
    const rc = this.roofs.instanceColor!.array as Float32Array;
    const sc = this.stacks.instanceColor!.array as Float32Array;
    const pc = this.plans.instanceColor!.array as Float32Array;
    let nb = 0;
    let ns = 0;
    let np = 0;
    const n = Math.min(MAX_BUILDINGS, buf.length / BUILDING_STRIDE);
    for (let id = 0; id < n; id++) {
      const o = id * BUILDING_STRIDE;
      const state = buf[o + BS_STATE]!;
      if (state !== B_DONE && state !== B_RISING && state !== B_PLANNED) continue;
      const t = BUILDINGS[buf[o + BS_TYPE]!]!;
      const tx = buf[o + BS_TX]!;
      const ty = buf[o + BS_TY]!;
      const cx = tx + t.w / 2;
      const cz = ty + t.h / 2;
      const colour = FACTION_COLOURS[t.faction]!;
      const trim = FACTION_TRIMS[t.faction]!;
      if (state === B_PLANNED) {
        this.tmp.makeScale(t.w, 1, t.h).setPosition(cx, 0, cz).toArray(plan, np * 16);
        writeColour(pc, np, colour);
        np++;
        continue;
      }
      const rising = state === B_RISING;
      const p = rising ? Math.max(0.08, buf[o + BS_PROGRESS]! / 1000) : 1;
      const height = BUILDING_HEIGHT[t.role] * p;
      // Walls fill their tile so a line of them joins up.
      const inset = t.role === 'wall' ? 0.04 : 0.3;
      const w = t.w - inset;
      const h = t.h - inset;
      this.tmp.makeScale(w, height, h).setPosition(cx, 0, cz).toArray(body, nb * 16);
      // Going up: pale scaffold colour, flickering while builders work.
      this.col.copy(colour);
      if (rising) this.col.lerp(SCAFFOLD, buf[o + BS_WORKING] ? 0.55 : 0.7);
      else this.col.multiplyScalar(0.8);
      writeColour(bc, nb, this.col);
      this.tmp.makeScale(w * 0.7, 0.25, h * 0.7).setPosition(cx, height, cz).toArray(roof, nb * 16);
      writeColour(rc, nb, rising ? SCAFFOLD : trim);
      nb++;
      if (!rising && (t.role === 'power' || t.role === 'radar' || t.role === 'refinery')) {
        const tall = t.role === 'radar' ? 2.6 : t.role === 'power' ? 1.6 : 1.0;
        const thick = t.role === 'radar' ? 0.18 : 0.55;
        const count = t.role === 'power' ? 2 : 1;
        for (let k = 0; k < count && ns < MAX_BUILDINGS * 2; k++) {
          const ox = count === 2 ? (k === 0 ? -0.35 : 0.35) * t.w * 0.5 : 0;
          this.tmp.makeScale(thick, tall, thick).setPosition(cx + ox, height, cz - h * 0.15).toArray(stack, ns * 16);
          writeColour(sc, ns, trim);
          ns++;
        }
      }
    }
    const done: [THREE.InstancedMesh, number][] = [
      [this.bodies, nb],
      [this.roofs, nb],
      [this.stacks, ns],
      [this.plans, np],
    ];
    for (const [m, c] of done) {
      m.count = c;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  }

  /** Scrap piles on each salvage field, fewer as it runs low (FIELD_STRIDE values each). */
  updateFields(buf: Int32Array): void {
    const arr = this.piles.instanceMatrix.array as Float32Array;
    let k = 0;
    const n = Math.min(this.fieldDiscs.length, buf.length / FIELD_STRIDE);
    for (let f = 0; f < n; f++) {
      const amount = buf[f * FIELD_STRIDE + 3]!;
      const max = buf[f * FIELD_STRIDE + 4]! || 1;
      const show = Math.ceil((PILES_PER_FIELD * amount) / max);
      const d = this.fieldDiscs[f]!;
      for (let p = 0; p < show; p++) {
        // Fixed scatter: golden-angle spiral inside the field.
        const a = p * 2.39996;
        const r = d.r * Math.sqrt((p + 0.5) / PILES_PER_FIELD);
        const s = 0.8 + ((p * 37) % 5) * 0.12;
        this.quat.setFromAxisAngle(UP, a);
        this.tmp.compose(this.pos.set(d.x + Math.cos(a) * r, 0, d.z + Math.sin(a) * r), this.quat, this.scl.set(s, s, s));
        this.tmp.toArray(arr, k * 16);
        k++;
      }
    }
    this.piles.count = k;
    this.piles.instanceMatrix.needsUpdate = true;
  }

  /** Shows or hides the see-through building used for placing. */
  setGhost(g: Ghost | null): void {
    if (!g) {
      this.ghostMesh.visible = false;
      return;
    }
    const t = BUILDINGS[g.type]!;
    const cells = g.cells ?? [g.tx, g.ty];
    const n = Math.min(GHOST_MAX, cells.length >> 1);
    const height = BUILDING_HEIGHT[t.role];
    for (let k = 0; k < n; k++) {
      this.tmp.makeScale(t.w, height, t.h).setPosition(cells[2 * k]! + t.w / 2, 0, cells[2 * k + 1]! + t.h / 2);
      this.ghostMesh.setMatrixAt(k, this.tmp);
      this.ghostMesh.setColorAt(k, (g.fits ? g.fits[k] : g.ok) ? GHOST_OK : GHOST_BAD);
    }
    this.ghostMesh.count = n;
    this.ghostMesh.instanceMatrix.needsUpdate = true;
    this.ghostMesh.instanceColor!.needsUpdate = true;
    this.ghostMesh.visible = true;
  }

  /** Outlines the selected building and shows its rally point, or hides both with null. */
  setBuildingMark(m: BuildingMark | null): void {
    this.outline.visible = m !== null;
    const rally = m !== null && m.rallyX !== undefined && m.rallyZ !== undefined;
    this.rallyPole.visible = rally;
    this.rallyLine.visible = rally;
    if (!m) return;
    this.outline.scale.set(m.w + 0.2, m.height + 0.1, m.h + 0.2);
    this.outline.position.set(m.tx + m.w / 2, 0, m.ty + m.h / 2);
    if (rally) {
      this.rallyPole.position.set(m.rallyX!, 0, m.rallyZ!);
      const pos = this.rallyLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setXYZ(0, m.tx + m.w / 2, 0.15, m.ty + m.h / 2);
      pos.setXYZ(1, m.rallyX!, 0.15, m.rallyZ!);
      pos.needsUpdate = true;
    }
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelScale));
    this.renderer.setSize(this.width, this.height, false);
    this.rig.resize(this.width, this.height);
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
    const bm = this.builders.instanceMatrix.array as Float32Array;
    const hm = this.hats.instanceMatrix.array as Float32Array;
    const cm = this.carriers.instanceMatrix.array as Float32Array;
    const nm = this.bins.instanceMatrix.array as Float32Array;
    const bmc = this.builders.instanceColor!.array as Float32Array;
    const hmc = this.hats.instanceColor!.array as Float32Array;
    const cmc = this.carriers.instanceColor!.array as Float32Array;
    const nmc = this.bins.instanceColor!.array as Float32Array;
    let nb = 0;
    let nc = 0;
    let k = 0;
    for (let i = 0; i < count; i++) {
      const o = i * UNIT_STRIDE;
      const flags = next[o + U_FLAGS]!;
      if (!(flags & FLAG_ALIVE)) {
        this.drawFlags[i] = 0;
        continue;
      }
      const type = UNITS[flags >> FLAG_TYPE_SHIFT];
      if (type && type.role !== 'tank') {
        const smooth = samePrev && (prev[o + U_FLAGS]! & FLAG_ALIVE) !== 0;
        const nx = next[o + U_X]! / SUB;
        const ny = next[o + U_Y]! / SUB;
        const x = smooth ? lerp(prev[o + U_X]! / SUB, nx, t) : nx;
        const y = smooth ? lerp(prev[o + U_Y]! / SUB, ny, t) : ny;
        const ha = (smooth ? lerpAngle(prev[o + U_HULL]!, next[o + U_HULL]!, t) : next[o + U_HULL]!) * ANGLE_TO_RAD;
        this.drawX[i] = x;
        this.drawZ[i] = y;
        this.drawFlags[i] = flags;
        const colour = FACTION_COLOURS[type.faction] ?? TEAM_COLOURS[0]!;
        const trim = FACTION_TRIMS[type.faction] ?? TEAM_COLOURS[0]!;
        if (type.role === 'builder' && nb < 512) {
          writeYaw(bm, nb, Math.cos(ha), Math.sin(ha), x, 0, y);
          writeYaw(hm, nb, Math.cos(ha), Math.sin(ha), x, 0, y);
          writeColour(bmc, nb, colour);
          writeColour(hmc, nb, HAT);
          nb++;
        } else if (type.role === 'harvester' && nc < 512) {
          writeYaw(cm, nc, Math.cos(ha), Math.sin(ha), x, 0, y);
          writeYaw(nm, nc, Math.cos(ha), Math.sin(ha), x, 0, y);
          writeColour(cmc, nc, colour);
          writeColour(nmc, nc, trim);
          nc++;
        }
        continue;
      }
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
      this.drawX[i] = x;
      this.drawZ[i] = y;
      this.drawFlags[i] = flags;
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
    for (let i = count; i < this.drawnCount; i++) this.drawFlags[i] = 0;
    this.drawnCount = count;
    for (const m of [this.hulls, this.turrets, this.barrels]) {
      m.count = k;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
    for (const [m, c] of [
      [this.builders, nb],
      [this.hats, nb],
      [this.carriers, nc],
      [this.bins, nc],
    ] as const) {
      m.count = c;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
    this.updateSelection(next, count);
    this.updateEffects(now);
  }

  /** Number of units in the last drawn snapshot. */
  get unitCount(): number {
    return this.drawnCount;
  }

  /** Stops waiting to be sent by Queue moves (tiles). */
  setQueue(spots: { x: number; z: number }[]): void {
    this.queueSpots = spots;
  }

  /** Shows a short-lived marker on the ground where an order was given. */
  addMarker(x: number, z: number, kind: MarkerKind, now: number): void {
    if (this.markerList.length >= MAX_MARKERS) this.markerList.shift();
    this.markerList.push({ x, z, colour: new THREE.Color(MARKER_COLOURS[kind]), start: now });
  }

  private updateSelection(next: Int32Array, count: number): void {
    this.billboard.copy(this.camera.quaternion);
    const ring = this.rings.instanceMatrix.array as Float32Array;
    const back = this.barBacks.instanceMatrix.array as Float32Array;
    const fill = this.barFills.instanceMatrix.array as Float32Array;
    const fillCol = this.barFills.instanceColor!.array as Float32Array;
    let k = 0;
    for (let i = 0; i < count; i++) {
      if (!this.selected[i] || !(this.drawFlags[i]! & FLAG_ALIVE)) continue;
      const x = this.drawX[i]!;
      const z = this.drawZ[i]!;
      writeYaw(ring, k, 1, 0, x, 0, z);
      this.pos.set(x, BAR_Y, z);
      this.scl.set(BAR_W + 0.08, BAR_H + 0.08, 1);
      this.tmp.compose(this.pos, this.billboard, this.scl).toArray(back, k * 16);
      const type = UNITS[next[i * UNIT_STRIDE + U_FLAGS]! >> FLAG_TYPE_SHIFT];
      const maxHp = !type || type.index === 0 ? CONFIG.tank.hp : type.hp;
      const f = Math.max(0, Math.min(1, next[i * UNIT_STRIDE + U_HP]! / maxHp));
      // Start the fill at the bar's left edge, measured along the camera's right.
      this.pos.set(-BAR_W / 2, 0, 0.01).applyQuaternion(this.billboard).add(this.scl.set(x, BAR_Y, z));
      this.scl.set(Math.max(0.001, BAR_W * f), BAR_H, 1);
      this.tmp.compose(this.pos, this.billboard, this.scl).toArray(fill, k * 16);
      this.col.setHSL((f * 120) / 360, 0.85, 0.5);
      fillCol[k * 3] = this.col.r;
      fillCol[k * 3 + 1] = this.col.g;
      fillCol[k * 3 + 2] = this.col.b;
      k++;
    }
    for (const m of [this.rings, this.barBacks, this.barFills]) {
      m.count = k;
      m.instanceMatrix.needsUpdate = true;
    }
    this.barFills.instanceColor!.needsUpdate = true;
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
    this.markerList = [];
    this.queueSpots = [];
    this.ghostMesh.visible = false;
    this.setBuildingMark(null);
    this.selected.fill(0);
    this.drawFlags.fill(0);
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

    this.markerList = this.markerList.filter((m) => now - m.start < MARKER_MS);
    const mm = this.markers.instanceMatrix.array as Float32Array;
    const mc = this.markers.instanceColor!.array as Float32Array;
    k = 0;
    for (const m of this.markerList) {
      const p = (now - m.start) / MARKER_MS;
      const s = 1.6 - p * 1.1;
      this.tmp.makeScale(s, 1, s).setPosition(m.x, 0, m.z).toArray(mm, k * 16);
      // Fade toward the ground colour as it shrinks.
      const fade = 1 - p * 0.6;
      mc[k * 3] = m.colour.r * fade;
      mc[k * 3 + 1] = m.colour.g * fade;
      mc[k * 3 + 2] = m.colour.b * fade;
      k++;
    }
    for (const q of this.queueSpots) {
      if (k >= MAX_MARKERS) break;
      this.tmp.makeScale(1, 1, 1).setPosition(q.x, 0, q.z).toArray(mm, k * 16);
      mc[k * 3] = this.queueColour.r;
      mc[k * 3 + 1] = this.queueColour.g;
      mc[k * 3 + 2] = this.queueColour.b;
      k++;
    }
    this.markers.count = k;
    this.markers.instanceMatrix.needsUpdate = true;
    this.markers.instanceColor!.needsUpdate = true;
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

  private instanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number,
    shadow: boolean,
    colours = shadow,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, capacity));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colours) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    if (shadow) this.casters.push(mesh);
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
    this.mapGroup.add(mesh);
  }

  /** Map 1's city: dark streets and blocks of buildings of varied heights. */
  private addCity(): void {
    const blocks = MAP1.blocks;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y, w, h] of blocks) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + w);
      y1 = Math.max(y1, y + h);
    }
    const streets = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 6, y1 - y0 + 6).rotateX(-Math.PI / 2), lambert(0x4b4f54));
    streets.position.set((x0 + x1) / 2, 0.025, (y0 + y1) / 2);
    streets.receiveShadow = true;
    this.mapGroup.add(streets);
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lambert(0xffffff), blocks.length * 4);
    const shades = [0x8a8f96, 0x9da3a8, 0x7b8086, 0xa9a39a, 0x8f8a84];
    let k = 0;
    blocks.forEach(([x, y, w, h], i) => {
      // Each block holds four buildings of different heights, with snow on the roofs by colour.
      for (let q = 0; q < 4; q++) {
        const qx = x + (q & 1) * (w / 2);
        const qy = y + (q >> 1) * (h / 2);
        const height = 2.5 + (((i * 7 + q * 3) % 6) * 1.1);
        this.tmp.makeScale(w / 2 - 0.25, height, h / 2 - 0.25).setPosition(qx + w / 4, 0, qy + h / 4);
        mesh.setMatrixAt(k, this.tmp);
        mesh.setColorAt(k, this.col.set(shades[(i + q) % shades.length]!));
        k++;
      }
    });
    mesh.receiveShadow = true;
    this.casters.push(mesh);
    this.mapGroup.add(mesh);
  }

  /** Map 1's forests: a snowy pine on every forest tile. */
  private addForests(): void {
    const trees: [number, number][] = [];
    for (const [x, y, w, h] of MAP1.forests) for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) trees.push([tx, ty]);
    const mesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.62, 2.2, 7).translate(0, 1.4, 0), lambert(0xffffff), trees.length);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.14, 0.4, 6).translate(0, 0.2, 0), lambert(0x4a3a2a), trees.length);
    trees.forEach(([tx, ty], i) => {
      const jx = ((i * 37) % 7) / 20 - 0.15;
      const jz = ((i * 53) % 7) / 20 - 0.15;
      const s = 0.85 + ((i * 11) % 5) * 0.08;
      this.tmp.makeScale(s, s, s).setPosition(tx + 0.5 + jx, 0, ty + 0.5 + jz);
      mesh.setMatrixAt(i, this.tmp);
      trunks.setMatrixAt(i, this.tmp);
      mesh.setColorAt(i, this.col.set(i % 3 === 0 ? 0x3e5a44 : 0x2f4a36));
    });
    this.casters.push(mesh);
    this.mapGroup.add(mesh, trunks);
  }

  private addSpawnPads(): void {
    CONFIG.map.spawns.forEach(([x, y, w, h], team) => {
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: TEAM_COLOURS[team]!, transparent: true, opacity: 0.12, depthWrite: false }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(x + w / 2, 0.03, y + h / 2);
      this.mapGroup.add(pad);
    });
  }
}

const SCAFFOLD = new THREE.Color(0xd8d2c0);
const HAT = new THREE.Color(0xffd23a);
const UP = new THREE.Vector3(0, 1, 0);

function lambert(colour: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: colour });
}

function writeColour(arr: Float32Array, k: number, c: THREE.Color): void {
  arr[k * 3] = c.r;
  arr[k * 3 + 1] = c.g;
  arr[k * 3 + 2] = c.b;
}

/** Flat, unlit material drawn over the ground without casting shadows. */
function overlay(colour: number, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: colour,
    // Transparent so these draw after the opaque tanks, in renderOrder.
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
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
