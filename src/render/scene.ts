import { EV_STRIKE, STRIKE_HIT } from '../sim/strikes';
import { StrikeMarks } from './strike-marks';
import * as THREE from 'three';
import { CONFIG } from '../sim/config';
import { FOG_CLEAR, FOG_SEEN } from '../sim/fog';
import { BUILDINGS, ECONOMY, FACTIONS, COMBAT, MAPS, UNITS, WEAPONS, fullHp, unitCapOf, type BuildingRole, type BuildingType, type MapDef, type UnitLook } from '../sim/catalog';
import {
  BS_AIM,
  BS_HP,
  BS_INSIDE,
  BS_LINK,
  EV_ARC,
  BS_OWNER,
  BS_PROGRESS,
  BS_STATE,
  BS_TX,
  BS_TY,
  BS_TYPE,
  BS_WORKING,
  BUILDING_STRIDE,
  EV_BUILDING_LOST,
  FIELD_STRIDE,
  defenseReach,
  isVehicle,
} from '../sim/base';
import { B_DONE, B_RISING } from '../sim/placement';
import {
  EV_DESTROYED,
  EV_FIRED,
  EV_PULSE,
  EV_PATCH,
  EVENT_STRIDE,
  FLAG_ALIVE,
  FLAG_OWNER_SHIFT,
  FLAG_TEAM,
  FLAG_TYPE_SHIFT,
  GAS_STRIDE,
  EV_BURROW,
  EV_LEAP,
  STATE_BURIED,
  STATE_LOAD,
  STATE_CORRODED,
  STATE_OFF,
  STATE_PLATED,
  STATE_SLOWED,
  WRECK_STRIDE,
  STATE_DUG,
  STATE_INSIDE,
  STATE_LOAD_SHIFT,
  STATE_VEHICLES_SHIFT,
  STATE_MENDING,
  STATE_OVERDRIVE,
  STATE_RANK,
  U_COOL,
  U_FLAGS,
  U_HP,
  U_HULL,
  U_STATE,
  U_TURRET,
  U_X,
  U_Y,
  UNIT_STRIDE,
} from '../sim/world';
import { TICK_MS } from '../sim/protocol';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CameraRig, type GroundPoint } from './camera-rig';
import { Heights, PLATEAU_HEIGHT, buildLandscape } from './landscape';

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
/** Most units a match can show. */
const MAX_IN_MATCH = Math.max(...MAPS.map(unitCapOf));
const ANGLE_TO_RAD = (2 * Math.PI) / 4096;
const TEAM_COLOURS = [new THREE.Color(0xe0a43a), new THREE.Color(0x4f8fd8)];
const FACTION_COLOURS = FACTIONS.map((f) => new THREE.Color(f.colour));
const FACTION_TRIMS = FACTIONS.map((f) => new THREE.Color(f.trim));
/** Behind the health in a bar, and how far a player's colour shows round it (tiles). */
const BAR_BACK = new THREE.Color(0x101010);
const BAR_EDGE = 0.24;
const FIRST_BUILDINGS = 256;
/** Chimneys, masts and roof markers for soldiers inside. */
const FIRST_STACKS = FIRST_BUILDINGS * 4;
const PILES_PER_FIELD = 18;
const MAX_FIELDS = Math.max(...MAPS.map((m) => m.fields.length));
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
  repair: 0.7,
  bank: 1.4,
  pad: 0.5,
  fence: 1.5,
  wall: 1.0,
  capstone: 3.2,
};

/** How tall a finished building of this role is drawn, in tiles. */
export function buildingHeight(t: BuildingType): number {
  // A Thick Wall stands taller than the wall it was.
  return BUILDING_HEIGHT[t.role] * (t.replaces >= 0 ? 1.5 : 1);
}

/**
 * The see-through building shown while choosing where to place one. A wall
 * shows one block per segment in `cells` (x, y tile pairs), coloured by `fits`.
 */
export interface Ghost {
  type: number;
  /** Set for a Capstone's strike being aimed: its square is shown instead of the building. */
  strike?: number;
  tx: number;
  ty: number;
  ok: boolean;
  cells?: number[];
  fits?: boolean[];
}

/** The selected building's outline and, for a producer, its rally point (tiles). */
export interface BuildingMark {
  type?: number;
  tx: number;
  ty: number;
  w: number;
  h: number;
  height: number;
  rallyX?: number;
  rallyZ?: number;
}

/** Red of a building or unit the player's selection is attacking. */
const TARGET_RED = new THREE.Color(0xff3b30);
/** The building your soldiers are on their way into. */
const ENTER_BLUE = new THREE.Color(0x3aa0ff);
const MAX_TARGET_OUTLINES = 8;
/** Range circles: orange for defenses that hit the ground, blue for those that hit aircraft only. */
const RANGE_GROUND = new THREE.Color(0xffb03a);
const RANGE_AIR = new THREE.Color(0x5ec8ff);
/** Green for repair buildings. */
const RANGE_REPAIR = new THREE.Color(0x6ee77a);
const GHOST_MAX = 32;
const GHOST_OK = new THREE.Color(0x6fe07a);
const GHOST_BAD = new THREE.Color(0xff5a4a);

/** How high aircraft fly above the ground (tiles). */
const AIR_HEIGHT = 2.6;
/** How near an aircraft's drawn spot a shot must end to go up to it (tiles). */
const AIR_HIT = 1.4;
/** Turns of a rotor a second, slow enough to see at 60 frames a second. */
const ROTOR_TURNS = 3.4;
const HULL_TOP = 0.65;
const TURRET_Y = HULL_TOP + 0.17;
const RECOIL_MS = 220;
const RECOIL_DIST = 0.28;
const FLASH_MS = 90;
const BLAST_MS = 650;
const MARKER_MS = 700;
/** Lightning: how long a bolt shows, how often it changes shape, and the pieces it is drawn in. */
const BOLT_MS = 180;
const BOLT_FLICKER_MS = 45;
const BOLT_PARTS = 5;
const MAX_BOLTS = 160;
const MAX_MARKERS = 64;
const BAR_W = 1.5;
const BAR_H = 0.2;
const BAR_Y = 1.7;
/** How dark the fog of war is (0..255): ground seen before, and ground never seen. */
const FOG_DIM = 115;
const FOG_DARK = 205;
/** The most the fog changes per drawn frame, so its edge glides. */
const FOG_STEP = 14;
const OVERDRIVE_GLOW = new THREE.Color(0xff6a1a);
const STIM_GLOW = new THREE.Color(0xff4fd8);
const GAS_TRAIL_GLOW = new THREE.Color(0xe8ff4a);
/** Wet concrete: sprayed, and on what it slows. */
const CONCRETE = new THREE.Color(0xb9b6ae);
/** Wrecks on the ground. */
const WRECK = new THREE.Color(0x2b2724);
/** A wreck sinks away in its last updates. */
const WRECK_SINK_TICKS = 45;
const MAX_WRECKS = 200;
/** Switched off by a pulse. */
const SWITCHED_OFF = new THREE.Color(0x20242c);
/** Bolts drawn outward for a pulse. */
const PULSE_BOLTS = 12;
const PULSE_MS = 500;
/** How often a switched-off unit throws a spark. */
const SPARK_EVERY_MS = 450;
/** Units and buildings eaten by acid. */
const CORRODED = new THREE.Color(0xeaf02a);
/** Gas lies between these two greens. */
const GAS_LIGHT = new THREE.Color(0xc6e64a);
const GAS_DARK = new THREE.Color(0x7fa82e);
/** How wide a tile's puff of gas is, in tiles, and in how many updates it thins out at the end. */
const GAS_SIZE = 2.1;
const GAS_THIN_TICKS = 18;
/** The share of the way a puff grows or shrinks to its size each drawn frame. */
const GAS_GLIDE = 0.12;
/** Puffs of a spray: how long they fly, how many a shot, and the most drawn. */
const SPRAY_MS = 420;
const SPRAY_PUFFS = 5;
const SPLASH_MS = 500;
const MAX_PUFFS = 800;
const GARRISON_PIP = new THREE.Color(0x7dff8a);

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
  /** Height of the ground at both ends. */
  from: number;
  to: number;
}

type AirLook = 'gyro' | 'drone' | 'duster' | 'crane';
const AIR_LOOKS: ReadonlySet<string> = new Set<AirLook>(['gyro', 'drone', 'duster', 'crane']);
/** How far behind its middle each aircraft's fin stands (tiles). */
const FIN_AT: Record<AirLook, number> = { gyro: -1.2, drone: -0.2, duster: -0.8, crane: -1.05 };
/** Rotors: forward, up and right of the middle (tiles), and size (1 is 2 tiles across). */
const ROTORS: Record<AirLook, readonly (readonly [number, number, number, number])[]> = {
  gyro: [[0.1, 0.6, 0, 1.05]],
  drone: [
    [0.53, 0.12, 0.53, 0.36],
    [0.53, 0.12, -0.53, 0.36],
    [-0.53, 0.12, 0.53, 0.36],
    [-0.53, 0.12, -0.53, 0.36],
  ],
  duster: [],
  crane: [
    [0.95, 0.62, 0, 1.05],
    [-1.05, 0.62, 0, 1.05],
  ],
};

/** Tier 3 vehicles, each from three shapes: `base` and `mark` turn with the hull (a Colossus Walker's mark with its guns), `top` with the guns; the Tunnel Boring Machine's top is its cutter head. */
type BigLook = 'borer' | 'colossus' | 'railgun';
const BIG_LOOKS: ReadonlySet<string> = new Set<BigLook>(['borer', 'colossus', 'railgun']);
/** How far above the usual height the health bar of a tall unit shows, and where a Colossus Walker's guns are. */
const TALL: Partial<Record<UnitLook, number>> = { colossus: 1.7, borer: 0.4, railgun: 0.3 };
const COLOSSUS_GUNS = 1.75;
const STEEL = new THREE.Color(0x767b80);
const DARK_STEEL = new THREE.Color(0x44484d);
/** Turns of the cutter head a second. */
const CUTTER_TURNS = 0.5;
/** An Apex Mutant's size next to a soldier's, and how high it leaps (tiles). */
const APEX_SIZE = 2.7;
const LEAP_HEIGHT = 2.6;
/** Earth thrown up by a Tunnel Boring Machine or a landing. */
const EARTH = new THREE.Color(0x8a6f4d);
const EARTH_MS = 900;
/** A railgun's beam. */
const BEAM_MS = 320;

/** Lightning from one spot to another (tiles; y is up). */
interface Bolt {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  start: number;
  /** How long it shows, when not BOLT_MS. */
  life?: number;
  /** A straight, thick beam rather than lightning. */
  beam?: boolean;
}

interface Burst {
  x: number;
  y: number;
  z: number;
  start: number;
  /** Scale of the burst (1 for a tank). */
  size?: number;
}

/** A puff of gas or acid flying from one spot to another (tiles; y is up), growing on the way. */
interface Puff {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  start: number;
  life: number;
  size: number;
  /** Its colour, when not that of gas. */
  colour?: THREE.Color;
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
  /** Height of the ground under each unit. */
  readonly drawY = new Float32Array(MAX_UNITS);
  /** The ground's heights on a match map; null on the tank test's flat ground. */
  private heights: Heights | null = null;
  private mapWidth = CONFIG.map.tiles;
  private mapHeight = CONFIG.map.tiles;
  /** Snapshot flags of each unit as last drawn (0 when not drawn). */
  readonly drawFlags = new Int32Array(MAX_UNITS);
  /** 1 for each selected unit; set by the controls. */
  readonly selected = new Uint8Array(MAX_UNITS);
  private drawnCount = 0;
  private readonly rings: THREE.InstancedMesh;
  private readonly barBacks: THREE.InstancedMesh;
  private readonly barFills: THREE.InstancedMesh;
  private readonly markers: THREE.InstancedMesh;
  /** One chevron for a Veteran, two for an Elite, over the health bar. */
  private readonly chevrons: THREE.InstancedMesh;
  /** The low bank of earth round a dug-in soldier. */
  private readonly banks: THREE.InstancedMesh;
  private fogTexture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  private readonly fogPlane: THREE.Mesh;
  /** The darkness each tile is gliding to. */
  private fogGoal = new Uint8Array(0);
  private fogMoving = false;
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
  private boltList: Bolt[] = [];
  /** The last spark thrown by each switched-off unit (its number in time). */
  private readonly sparks = new Int32Array(MAX_UNITS);
  /** Lightning, and the wires of live fences. */
  private readonly bolts: THREE.InstancedMesh;
  private readonly wires: THREE.InstancedMesh;
  /** Gas lying on the ground, and the puffs of sprays and acid. */
  private readonly gas: THREE.InstancedMesh;
  private readonly puffs: THREE.InstancedMesh;
  private readonly wrecks: THREE.InstancedMesh;
  /** Aircraft by look, their tail fins in the owner's colour, rotors, and a dark spot on the ground below each where shadows are off. */
  private readonly aircraft: Record<AirLook, THREE.InstancedMesh>;
  private readonly fins: THREE.InstancedMesh;
  private readonly rotors: THREE.InstancedMesh;
  private readonly airShadows: THREE.InstancedMesh;
  /** Tier 3 vehicles by look. */
  private readonly big: Record<BigLook, { base: THREE.InstancedMesh; top: THREE.InstancedMesh; mark: THREE.InstancedMesh }>;
  /** The leaps under way, by unit number. */
  private readonly leaps = new Map<number, { start: number; dur: number }>();
  /** How much higher than usual each unit's health bar shows. */
  private readonly drawTall = new Float32Array(MAX_UNITS);
  private lastEarth = 0;
  /** The aircraft in the last picture, by unit number. */
  private flying: number[] = [];
  /** 1 for each unit drawn in the air. */
  private readonly drawAir = new Uint8Array(MAX_UNITS);
  /** By tile: how much of a full puff to show (0..1), and how much is drawn now. */
  private readonly gasTiles = new Map<number, { goal: number; now: number }>();
  private puffList: Puff[] = [];
  /** The two tanks on a Fume Carrier's back, and a green pip for each soldier in it. */
  private readonly canisters: THREE.InstancedMesh;
  private readonly pips: THREE.InstancedMesh;
  /** Blue rings under the carriers selected soldiers are heading into. */
  private readonly enterRings: THREE.InstancedMesh;
  private enteredUnits: readonly number[] = [];
  private flashList: Burst[] = [];
  private blastList: Burst[] = [];
  private readonly strikes: StrikeMarks;
  private width = 1;
  private height = 1;
  private pixelScale = 2;
  private shadows = true;
  private readonly tmp = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly roll = new THREE.Quaternion();
  private mapGroup = new THREE.Group();
  private readonly soldiers: THREE.InstancedMesh;
  private readonly helmets: THREE.InstancedMesh;
  private readonly rifles: THREE.InstancedMesh;
  private readonly legs: THREE.InstancedMesh;
  private readonly guns: THREE.InstancedMesh;
  private readonly bBarBacks: THREE.InstancedMesh;
  private readonly bBarFills: THREE.InstancedMesh;
  /** The factions playing (player first), for unit colours; null outside a match. */
  private factions: readonly number[] | null = null;
  /** Each player's colour in a match of four, on trim and round health bars; empty with two. */
  private playerColours: THREE.Color[] = [];
  /** The last building snapshot, for blasts where a building fell. */
  private lastBuildings: Int32Array = new Int32Array(0);
  private readonly carriers: THREE.InstancedMesh;
  private readonly bins: THREE.InstancedMesh;
  private readonly bodies: THREE.InstancedMesh;
  private readonly roofs: THREE.InstancedMesh;
  private readonly stacks: THREE.InstancedMesh;
  private readonly piles: THREE.InstancedMesh;
  private readonly ghostMesh: THREE.InstancedMesh;
  /** How far a defense being placed will fire: a faint disc with a bright edge, laid on the ground. */
  private readonly rangeMark: THREE.Group;
  /** Where the circle lies now: x, z and radius. */
  private rangeShown: [number, number, number] = [-1, -1, 0];
  /** Middles of the player's finished repair buildings, in tiles. */
  private bays: [number, number][] = [];
  private readonly rangeMaterials: THREE.MeshBasicMaterial[];
  private readonly outline: THREE.LineSegments;
  /** Red outlines and rings on what the selected units were told to attack. */
  private readonly targetOutlines: THREE.LineSegments[] = [];
  private readonly redLine = new THREE.LineBasicMaterial({ color: TARGET_RED, depthTest: false, transparent: true });
  private readonly blueLine = new THREE.LineBasicMaterial({ color: ENTER_BLUE, depthTest: false, transparent: true });
  private readonly targetRings: THREE.InstancedMesh;
  private aimedBuildings: ReadonlySet<number> = new Set();
  private enteredBuildings: ReadonlySet<number> = new Set();
  private aimedUnits: readonly number[] = [];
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
    this.rig = new CameraRig(this.camera, { width: tiles, height: tiles });

    this.scene.add(new THREE.HemisphereLight(0xdfe8d8, 0x2a2f24, 1.5));
    this.sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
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
      MAX_IN_MATCH,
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
    this.barBacks = this.instanced(new THREE.PlaneGeometry(1, 1), overlay(0xffffff, 0.75), MAX_UNITS * 2, false, true);
    // Fill grows from its left edge, so scaling x shortens it toward the left.
    this.barFills = this.instanced(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), overlay(0xffffff), MAX_UNITS, false, true);
    this.barBacks.renderOrder = 2;
    this.barFills.renderOrder = 3;
    const markerGeo = new THREE.RingGeometry(0.55, 0.85, 24).rotateX(-Math.PI / 2).translate(0, 0.06, 0);
    this.markers = this.instanced(markerGeo, overlay(0xffffff), MAX_MARKERS, false, true);

    this.markers.renderOrder = 2; // over the fog
    const arm = (side: number): THREE.BufferGeometry =>
      new THREE.PlaneGeometry(0.42, 0.13).rotateZ(-side * 0.6).translate(side * 0.16, 0, 0);
    this.chevrons = this.instanced(mergeBoxes([arm(-1), arm(1)]), overlay(0xffd24a), MAX_UNITS * 2, false);
    this.chevrons.renderOrder = 3;
    this.banks = this.instanced(new THREE.TorusGeometry(0.42, 0.13, 5, 12).rotateX(-Math.PI / 2).translate(0, 0.08, 0), lambert(0x6b5a40), MAX_IN_MATCH, false);

    // Fog of war: a dark sheet over the ground, one texture pixel per tile, drawn over everything standing in it.
    // Its size and shape come with the map (sizeFog).
    this.fogPlane = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }));
    this.fogPlane.frustumCulled = false;
    this.fogPlane.renderOrder = 1;
    this.fogPlane.visible = false;
    this.scene.add(this.fogPlane);

    // Aircraft, nose toward +x. Rotors are drawn apart, so that they can turn.
    this.aircraft = {
      gyro: this.instanced(
        mergeBoxes([
          new THREE.BoxGeometry(1.1, 0.5, 0.55).translate(0.25, 0, 0),
          new THREE.BoxGeometry(1.1, 0.16, 0.16).translate(-0.8, 0.08, 0),
          new THREE.BoxGeometry(0.35, 0.08, 1.5).translate(0.15, -0.08, 0),
          new THREE.BoxGeometry(0.65, 0.18, 0.18).translate(0.25, -0.14, -0.7),
          new THREE.BoxGeometry(0.65, 0.18, 0.18).translate(0.25, -0.14, 0.7),
          new THREE.BoxGeometry(0.1, 0.35, 0.1).translate(0.1, 0.4, 0),
        ]),
        lambert(0xffffff),
        MAX_IN_MATCH,
        true,
      ),
      drone: this.instanced(
        mergeBoxes([
          new THREE.CylinderGeometry(0.34, 0.42, 0.26, 10),
          new THREE.BoxGeometry(1.5, 0.08, 0.1).rotateY(Math.PI / 4),
          new THREE.BoxGeometry(1.5, 0.08, 0.1).rotateY(-Math.PI / 4),
          new THREE.BoxGeometry(0.4, 0.1, 0.1).translate(0.45, -0.12, 0),
        ]),
        lambert(0xffffff),
        MAX_IN_MATCH,
        true,
      ),
      duster: this.instanced(
        mergeBoxes([
          new THREE.BoxGeometry(1.8, 0.36, 0.36),
          new THREE.BoxGeometry(0.45, 0.06, 2.3).translate(0.35, 0.36, 0),
          new THREE.BoxGeometry(0.45, 0.06, 2.0).translate(0.3, -0.16, 0),
          new THREE.BoxGeometry(0.06, 0.5, 0.06).translate(0.35, 0.1, -0.75),
          new THREE.BoxGeometry(0.06, 0.5, 0.06).translate(0.35, 0.1, 0.75),
          new THREE.BoxGeometry(0.25, 0.06, 0.9).translate(-0.8, 0.08, 0),
          new THREE.BoxGeometry(0.08, 0.08, 2.4).translate(-0.05, -0.28, 0),
        ]),
        lambert(0xffffff),
        MAX_IN_MATCH,
        true,
      ),
      crane: this.instanced(
        mergeBoxes([
          new THREE.BoxGeometry(2.5, 0.22, 0.4).translate(-0.05, 0.2, 0),
          new THREE.BoxGeometry(0.6, 0.6, 0.7).translate(1.1, 0, 0),
          new THREE.BoxGeometry(0.12, 0.7, 0.9).translate(0.55, -0.1, 0),
          new THREE.BoxGeometry(0.12, 0.7, 0.9).translate(-0.9, -0.1, 0),
          new THREE.BoxGeometry(0.14, 0.35, 0.14).translate(0.95, 0.42, 0),
          new THREE.BoxGeometry(0.14, 0.35, 0.14).translate(-1.05, 0.42, 0),
        ]),
        lambert(0xffffff),
        MAX_IN_MATCH,
        true,
      ),
    };
    this.fins = this.instanced(new THREE.BoxGeometry(0.34, 0.46, 0.07).translate(0, 0.23, 0), lambert(0xffffff), MAX_IN_MATCH, false, true);
    this.rotors = this.instanced(
      mergeBoxes([new THREE.BoxGeometry(2, 0.03, 0.12), new THREE.BoxGeometry(0.12, 0.03, 2)]),
      new THREE.MeshLambertMaterial({ color: 0x23272c, transparent: true, opacity: 0.75 }),
      MAX_IN_MATCH * 4,
      false,
      false,
    );
    this.airShadows = this.instanced(new THREE.CircleGeometry(0.75, 16).rotateX(-Math.PI / 2).translate(0, 0.05, 0), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }), MAX_IN_MATCH, false, false);

    // Tier 3 vehicles.
    const at = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => g.translate(x, y, z);
    const box3 = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => at(new THREE.BoxGeometry(w, h, d), x, y, z);
    const both = (part: (side: number) => THREE.BufferGeometry): THREE.BufferGeometry[] => [part(-1), part(1)];
    const big = (parts: THREE.BufferGeometry[], shadow: boolean): THREE.InstancedMesh => this.instanced(mergeBoxes(parts), lambert(0xffffff), MAX_IN_MATCH, shadow, true);
    this.big = {
      borer: {
        base: big([at(new THREE.CylinderGeometry(0.72, 0.72, 2.1, 14).rotateZ(Math.PI / 2), -0.25, 0.85, 0), ...both((s) => box3(2.3, 0.5, 0.4, -0.2, 0.25, s * 0.62))], true),
        // Points along +x from its own middle, so that it can spin.
        top: big([new THREE.CylinderGeometry(0.72, 0.8, 0.22, 14).rotateZ(-Math.PI / 2), at(new THREE.ConeGeometry(0.66, 0.6, 8).rotateZ(-Math.PI / 2), 0.38, 0, 0), box3(0.34, 0.14, 1.62, 0.12, 0, 0), box3(0.34, 1.62, 0.14, 0.12, 0, 0)], true),
        mark: big([at(new THREE.CylinderGeometry(0.75, 0.75, 0.22, 14).rotateZ(Math.PI / 2), 0.35, 0.85, 0), at(new THREE.CylinderGeometry(0.75, 0.75, 0.22, 14).rotateZ(Math.PI / 2), -0.95, 0.85, 0)], false),
      },
      colossus: {
        base: big([...both((s) => box3(0.34, 0.85, 0.34, 0.12, 0.95, s * 0.52)), ...both((s) => box3(0.3, 0.75, 0.3, -0.08, 0.4, s * 0.52)), ...both((s) => box3(0.85, 0.16, 0.5, 0.05, 0.08, s * 0.52)), box3(0.6, 0.3, 1.1, 0, 1.35, 0)], true),
        top: big([box3(1.15, 0.85, 1.15, 0, 1.9, 0), box3(0.45, 0.3, 0.5, 0.6, 2.1, 0), ...both((s) => box3(1.5, 0.22, 0.22, 0.7, COLOSSUS_GUNS, s * 0.8)), ...both((s) => box3(0.6, 0.45, 0.35, -0.05, COLOSSUS_GUNS, s * 0.8)), ...both((s) => at(new THREE.BoxGeometry(0.75, 0.09, 0.09).rotateZ(0.7), -0.1, 2.65, s * 0.14))], true),
        mark: big([...both((s) => box3(0.8, 0.14, 0.45, -0.05, 2.3, s * 0.72)), box3(0.5, 0.12, 0.4, -0.35, 2.4, 0)], false),
      },
      railgun: {
        base: big([box3(2.3, 0.4, 1.0, -0.1, 0.5, 0), ...both((s) => box3(2.2, 0.42, 0.32, -0.1, 0.24, s * 0.6)), box3(0.5, 0.5, 0.9, 0.85, 0.85, 0)], true),
        top: big([...both((s) => box3(2.7, 0.13, 0.12, 0.65, 1.32, s * 0.15)), box3(0.8, 0.36, 0.72, -0.5, 1.15, 0), ...[0.1, 0.7, 1.3].map((x) => box3(0.12, 0.26, 0.5, x, 1.32, 0))], true),
        mark: big([...both((s) => at(new THREE.CylinderGeometry(0.17, 0.17, 0.8, 8).rotateZ(Math.PI / 2), -0.6, 1.42, s * 0.24))], false),
      },
    };

    // Harvesters: a long chassis with a bin.
    this.carriers = this.instanced(new THREE.BoxGeometry(2.0, 0.55, 1.3).translate(0, 0.42, 0), lambert(0xffffff), MAX_IN_MATCH, true);
    this.bins = this.instanced(new THREE.BoxGeometry(1.1, 0.55, 1.1).translate(-0.3, 0.95, 0), lambert(0xffffff), MAX_IN_MATCH, true);
    // Soldiers: a slim figure, a helmet in the faction's trim and a rifle pointing where they aim.
    this.soldiers = this.instanced(new THREE.BoxGeometry(0.32, 0.72, 0.36).translate(0, 0.36, 0), lambert(0xffffff), MAX_IN_MATCH, true);
    this.helmets = this.instanced(new THREE.SphereGeometry(0.17, 8, 6).translate(0, 0.82, 0), lambert(0xffffff), MAX_IN_MATCH, false, true);
    this.rifles = this.instanced(new THREE.BoxGeometry(0.55, 0.07, 0.07).translate(0.25, 0.5, 0.12), lambert(0x2a2a2a), MAX_IN_MATCH, false, false);
    // Mechs walk on two legs under the hull.
    const legGeo = new THREE.BoxGeometry(0.22, 0.62, 0.22);
    const leftLeg = legGeo.clone().translate(0, 0.31, -0.38);
    const rightLeg = legGeo.clone().translate(0, 0.31, 0.38);
    this.legs = this.instanced(mergeBoxes([leftLeg, rightLeg]), lambert(0x4a4a4a), MAX_IN_MATCH, true, false);
    // Defense guns turn on their building's roof.
    this.guns = this.instanced(
      mergeBoxes([new THREE.BoxGeometry(0.7, 0.4, 0.7).translate(0, 0.2, 0), new THREE.BoxGeometry(0.9, 0.12, 0.12).translate(0.75, 0.25, 0)]),
      lambert(0xffffff),
      FIRST_BUILDINGS,
      true,
    );
    // Health bars over damaged buildings.
    this.bBarBacks = this.instanced(new THREE.PlaneGeometry(1, 1), overlay(0xffffff, 0.75), FIRST_BUILDINGS, false, true);
    this.bBarFills = this.instanced(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), overlay(0xffffff), FIRST_BUILDINGS, false, true);
    this.bBarBacks.renderOrder = 2;
    this.bBarFills.renderOrder = 3;

    const beam = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0);
    this.bolts = this.instanced(beam, new THREE.MeshBasicMaterial({ color: 0x4fc3ff }), MAX_BOLTS * BOLT_PARTS, false);
    this.wires = this.instanced(beam.clone(), new THREE.MeshBasicMaterial({ color: 0x8fe6ff }), 64, false);

    this.strikes = new StrikeMarks(this.scene, (x, z) => this.heightAt(x, z));
    const puff = puffTexture();
    const cloud = (opacity: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map: puff, transparent: true, opacity, depthWrite: false });
    this.wrecks = this.instanced(hullGeo, new THREE.MeshLambertMaterial({ color: WRECK }), MAX_WRECKS, false);
    this.wrecks.visible = false;
    this.gas = this.instanced(new THREE.PlaneGeometry(1, 1), cloud(0.5), 512, false, true);
    this.puffs = this.instanced(new THREE.PlaneGeometry(1, 1), cloud(0.6), MAX_PUFFS, false, true);
    const canister = (side: number): THREE.BufferGeometry => new THREE.CylinderGeometry(0.27, 0.27, 1.25, 10).rotateZ(Math.PI / 2).translate(-0.3, 0.95, side * 0.31);
    this.canisters = this.instanced(mergeBoxes([canister(-1), canister(1)]), lambert(0xffffff), MAX_IN_MATCH, true);
    this.pips = this.instanced(new THREE.PlaneGeometry(0.2, 0.2), overlay(0x7dff8a), MAX_IN_MATCH, false);
    this.pips.renderOrder = 3;

    // Buildings: a body, a roof in the faction's trim colour, and a chimney or mast for some.
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.bodies = this.instanced(box, lambert(0xffffff), FIRST_BUILDINGS, true);
    this.roofs = this.instanced(box.clone(), lambert(0xffffff), FIRST_BUILDINGS, true);
    this.stacks = this.instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 10).translate(0, 0.5, 0), lambert(0xffffff), FIRST_STACKS, true);
    this.piles = this.instanced(new THREE.BoxGeometry(0.7, 0.45, 0.7).translate(0, 0.22, 0), lambert(0x6f6a62), MAX_FIELDS * PILES_PER_FIELD, true, false);
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
    this.ghostMesh = new THREE.InstancedMesh(box.clone(), ghostMat, GHOST_MAX);
    for (let k = 0; k < GHOST_MAX; k++) this.ghostMesh.setColorAt(k, GHOST_OK);
    this.ghostMesh.frustumCulled = false;
    this.ghostMesh.visible = false;
    this.ghostMesh.renderOrder = 4;
    this.scene.add(this.ghostMesh);
    this.rangeMaterials = [overlay(0xffffff, 0.12), overlay(0xffffff, 0.9)];
    const disc = new THREE.Mesh(roundSheet(0, 1, 24), this.rangeMaterials[0]);
    const edge = new THREE.Mesh(roundSheet(0.982, 1, 1), this.rangeMaterials[1]);
    disc.frustumCulled = false;
    edge.frustumCulled = false;
    disc.renderOrder = 2; // over the fog
    edge.renderOrder = 2;
    this.rangeMark = new THREE.Group().add(disc, edge);
    this.rangeMark.visible = false;
    this.scene.add(this.rangeMark);

    // The selected building: a bright outline, and a flag on a line to its rally point.
    const lineMat = new THREE.LineBasicMaterial({ color: 0x7dff8a, depthTest: false, transparent: true });
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(box.clone()), lineMat);
    this.outline.renderOrder = 5;
    this.outline.visible = false;
    for (let k = 0; k < MAX_TARGET_OUTLINES; k++) {
      const m = new THREE.LineSegments(this.outline.geometry, this.redLine);
      m.renderOrder = 5;
      m.visible = false;
      this.targetOutlines.push(m);
      this.scene.add(m);
    }
    this.targetRings = this.instanced(ringGeo, overlay(0xff3b30), MAX_UNITS, false);
    this.enterRings = this.instanced(ringGeo, overlay(ENTER_BLUE.getHex()), 64, false);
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

    this.setMap(null);
    this.setShadows(true);
  }

  /** Switches the ground: a match map, or null for the tank test's. */
  setMap(map: MapDef | null): void {
    this.scene.remove(this.mapGroup);
    this.mapGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      (m.material as THREE.MeshLambertMaterial | undefined)?.map?.dispose();
      const idx = this.casters.indexOf(o);
      if (idx >= 0) this.casters.splice(idx, 1);
    });
    this.fieldDiscs = [];
    this.scene.background = new THREE.Color(map ? 0x2a2e33 : 0x1c1f1a);
    this.mapWidth = map ? map.width : CONFIG.map.tiles;
    this.mapHeight = map ? map.height : CONFIG.map.tiles;
    if (map) {
      this.heights = new Heights(map.ground);
      this.mapGroup = buildLandscape(map, this.heights, this.casters);
      for (const f of map.fields) this.fieldDiscs.push({ x: f.x + 0.5, z: f.y + 0.5, r: f.radius });
    } else {
      this.heights = null;
      this.mapGroup = new THREE.Group();
      this.addTestGround();
    }
    this.scene.add(this.mapGroup);
    this.rig.setBounds(this.mapWidth, this.mapHeight);
    this.sizeFog(map ? this.heights : null);
    this.aimSun(this.mapWidth / 2, this.mapHeight / 2);
    this.bodies.count = 0;
    this.roofs.count = 0;
    this.stacks.count = 0;
    this.piles.count = 0;
    this.guns.count = 0;
    this.bBarBacks.count = 0;
    this.bBarFills.count = 0;
    this.lastBuildings = new Int32Array(0);
    this.setShadows(this.shadows);
  }

  /** Height of the ground at a spot (tiles). */
  heightAt(x: number, z: number): number {
    return this.heights ? this.heights.at(x, z) : 0;
  }

  /** The spot on the ground under a screen point, or null above the horizon. */
  pick(x: number, y: number): GroundPoint | null {
    const h = this.heights;
    return h ? this.rig.screenToTerrain(x, y, (gx, gz) => h.at(gx, gz), PLATEAU_HEIGHT) : this.rig.screenToGround(x, y);
  }

  /** Whether a spot is on a plateau. */
  private high(x: number, z: number): boolean {
    const g = this.heights?.ground;
    if (!g || x < 0 || z < 0 || x >= g.width || z >= g.height) return false;
    return g.level[Math.floor(z) * g.width + Math.floor(x)] === 1;
  }

  /** Points the sun at a spot. On a large map it follows the view, so shadows stay as sharp as on a small one. */
  private aimSun(x: number, z: number): void {
    if (x === this.sun.target.position.x && z === this.sun.target.position.z) return;
    this.sun.position.set(x + 40, 90, z - 30);
    this.sun.target.position.set(x, 0, z);
  }

  /** A sheet of fog as large as the map, lying on its ground. */
  private sizeFog(heights: Heights | null): void {
    const w = this.mapWidth;
    const h = this.mapHeight;
    this.fogGoal = new Uint8Array(w * h);
    this.fogTexture.dispose();
    this.fogTexture = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h);
    this.fogTexture.magFilter = THREE.LinearFilter;
    this.fogTexture.minFilter = THREE.LinearFilter;
    this.fogPlane.geometry.dispose();
    // The texture's first row is the map's top edge.
    this.fogPlane.geometry = heights ? heights.geometry(true).translate(0, 0.1, 0) : new THREE.PlaneGeometry(w, h).rotateX(Math.PI / 2).translate(w / 2, 0.1, h / 2);
    const mat = this.fogPlane.material as THREE.MeshBasicMaterial;
    mat.map = this.fogTexture;
    // Seen from the front only, so ground behind a cliff isn't darkened twice.
    mat.side = heights ? THREE.FrontSide : THREE.DoubleSide;
    mat.needsUpdate = true;
  }

  /** The player's fog of war (a FOG_ value per tile), or null for none. */
  setFog(tiles: Uint8Array | null): void {
    const first = !this.fogPlane.visible;
    this.fogPlane.visible = tiles !== null;
    if (!tiles) return;
    const w = this.mapWidth;
    const h = this.mapHeight;
    const dark = (c: number): number => (tiles[c] === FOG_CLEAR ? 0 : tiles[c] === FOG_SEEN ? FOG_DIM : FOG_DARK);
    // Each tile takes the average of the tiles round it, so the edge is a soft curve rather than steps.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const row = Math.max(0, Math.min(h - 1, y + dy)) * w;
          for (let dx = -1; dx <= 1; dx++) sum += dark(row + Math.max(0, Math.min(w - 1, x + dx)));
        }
        this.fogGoal[y * w + x] = Math.round(sum / 9);
      }
    }
    this.fogMoving = true;
    if (first) this.glideFog(255);
  }

  /** Moves the fog drawn toward what it should be, by at most `step` a tile. */
  private glideFog(step: number): void {
    if (!this.fogMoving) return;
    const px = this.fogTexture.image.data as Uint8Array;
    this.fogMoving = false;
    for (let c = 0; c < this.fogGoal.length; c++) {
      const d = this.fogGoal[c]! - px[4 * c + 3]!;
      if (d === 0) continue;
      px[4 * c + 3]! += Math.max(-step, Math.min(step, d));
      this.fogMoving = true;
    }
    this.fogTexture.needsUpdate = true;
  }

  /**
   * The factions in the match (player first), so units take their faction's colours; null for the tank tests.
   * With more than two players, `colours` tells whose is whose.
   */
  setFactions(f: readonly number[] | null, colours: readonly string[] = []): void {
    this.factions = f;
    this.playerColours = f && f.length > 2 ? colours.map((c) => new THREE.Color(c)) : [];
  }

  /** A unit's body colour: its faction's in a match (darker for the other side when both play the same faction), else its team's. */
  private unitColour(faction: number, team: number, out: THREE.Color): THREE.Color {
    if (!this.factions || faction < 0) return out.copy(TEAM_COLOURS[team ? 1 : 0]!);
    out.copy(FACTION_COLOURS[faction]!);
    if (this.factions.length === 2 && team === 1 && this.factions[0] === this.factions[1]) out.multiplyScalar(0.55);
    return out;
  }

  /** Makes the building meshes large enough for all the buildings in a snapshot, however many there are. */
  private makeRoomForBuildings(buf: Int32Array): void {
    let standing = 0;
    let stacks = 0;
    for (let o = 0; o < buf.length; o += BUILDING_STRIDE) {
      if (buf[o + BS_STATE] !== B_DONE && buf[o + BS_STATE] !== B_RISING) continue;
      standing++;
      stacks += buf[o + BS_INSIDE]! + (BUILDINGS[buf[o + BS_TYPE]!]!.role === 'wall' ? 0 : 2);
    }
    for (const m of [this.bodies, this.roofs, this.guns, this.bBarFills]) makeRoom(m, standing);
    makeRoom(this.bBarBacks, standing * 2); // an edge in the player's colour, then the bar
    makeRoom(this.stacks, stacks);
  }

  /** Draws the buildings in a snapshot (BUILDING_STRIDE values each). */
  updateBuildings(buf: Int32Array): void {
    this.makeRoomForBuildings(buf);
    const body = this.bodies.instanceMatrix.array as Float32Array;
    const roof = this.roofs.instanceMatrix.array as Float32Array;
    makeRoom(this.wires, (buf.length / BUILDING_STRIDE) * 4);
    const wire = this.wires.instanceMatrix.array as Float32Array;
    let nw = 0;
    const stack = this.stacks.instanceMatrix.array as Float32Array;
    const bc = this.bodies.instanceColor!.array as Float32Array;
    const rc = this.roofs.instanceColor!.array as Float32Array;
    const sc = this.stacks.instanceColor!.array as Float32Array;
    this.bays.length = 0;
    let nb = 0;
    let ns = 0;
    let ng = 0;
    let nh = 0;
    let ne = 0;
    let aims = 0;
    for (const m of this.targetOutlines) m.visible = false;
    const gun = this.guns.instanceMatrix.array as Float32Array;
    const gc = this.guns.instanceColor!.array as Float32Array;
    const hb = this.bBarBacks.instanceMatrix.array as Float32Array;
    const hbc = this.bBarBacks.instanceColor!.array as Float32Array;
    const hf = this.bBarFills.instanceMatrix.array as Float32Array;
    const hfc = this.bBarFills.instanceColor!.array as Float32Array;
    this.lastBuildings = buf;
    const n = buf.length / BUILDING_STRIDE;
    for (let id = 0; id < n; id++) {
      const o = id * BUILDING_STRIDE;
      const state = buf[o + BS_STATE]!;
      if (state !== B_DONE && state !== B_RISING) continue;
      const t = BUILDINGS[buf[o + BS_TYPE]!]!;
      const tx = buf[o + BS_TX]!;
      const ty = buf[o + BS_TY]!;
      const cx = tx + t.w / 2;
      const cz = ty + t.h / 2;
      const base = this.heightAt(cx, cz);
      const colour = FACTION_COLOURS[t.faction]!;
      const trim = this.playerColours[buf[o + BS_OWNER]!] ?? FACTION_TRIMS[t.faction]!;
      const rising = state === B_RISING;
      if (t.role === 'repair' && !rising && buf[o + BS_OWNER] === 0) this.bays.push([cx, cz]);
      const p = rising ? Math.max(0.08, buf[o + BS_PROGRESS]! / 1000) : 1;
      const height = buildingHeight(t) * p;
      // Walls fill their tile so a line of them joins up.
      const inset = t.role === 'wall' ? 0.04 : t.role === 'fence' ? 0.6 : 0.3;
      const w = t.w - inset;
      const h = t.h - inset;
      this.tmp.makeScale(w, height, h).setPosition(cx, base, cz).toArray(body, nb * 16);
      // Going up: pale scaffold colour, brighter while it moves on (it waits when Scrap runs out).
      this.col.copy(colour);
      if (rising) this.col.lerp(SCAFFOLD, buf[o + BS_WORKING]! & 4 ? 0.55 : 0.7);
      else this.col.multiplyScalar(0.8);
      if (buf[o + BS_WORKING]! & 16) this.col.lerp(CORRODED, 0.55);
      if (buf[o + BS_WORKING]! & 32) this.col.lerp(SWITCHED_OFF, 0.7);
      // A building your selected units were told to attack glows red; one they are going into, blue.
      const aimed = this.aimedBuildings.has(id) ? TARGET_RED : this.enteredBuildings.has(id) ? ENTER_BLUE : null;
      if (aimed) {
        this.col.lerp(aimed, 0.65);
        const mark = this.targetOutlines[aims++];
        if (mark) {
          mark.visible = true;
          mark.material = aimed === TARGET_RED ? this.redLine : this.blueLine;
          mark.scale.set(t.w + 0.2, height + 0.1, t.h + 0.2);
          mark.position.set(cx, base, cz);
        }
      }
      writeColour(bc, nb, this.col);
      this.tmp.makeScale(w * 0.7, 0.25, h * 0.7).setPosition(cx, base + height, cz).toArray(roof, nb * 16);
      writeColour(rc, nb, aimed ?? (rising ? SCAFFOLD : trim));
      nb++;
      // A live fence: two wires to the next pylon east, and south.
      const link = buf[o + BS_LINK]!;
      if (!rising && link) {
        for (const [ex, ez] of [[link & 7, 0], [0, link >> 3]] as const) {
          if (!ex && !ez) continue;
          const far = this.heightAt(cx + ex, cz + ez);
          for (const up of [0.5, 1.1]) writeBeam(wire, nw++, cx, base + up, cz, cx + ex, far + up, cz + ez, 0.09);
        }
      }
      if (!rising && t.weapon >= 0) {
        const a = buf[o + BS_AIM]! * ANGLE_TO_RAD;
        writeYaw(gun, ng, Math.cos(a), Math.sin(a), cx, base + height + 0.25, cz);
        writeColour(gc, ng, trim);
        ng++;
      }
      // A green stub round the edge of the roof for each soldier inside: near side first, then far side, left and right.
      const inside = buf[o + BS_INSIDE]!;
      for (let k = 0; k < inside; k++) {
        const along = ((k % 4) - 1.5) * 0.4;
        const side = k >> 2;
        const px = side === 0 || side === 1 ? along : k % 2 ? 0.62 : -0.62;
        const pz = side === 0 ? 0.62 : side === 1 ? -0.62 : k % 4 < 2 ? -0.2 : 0.2;
        this.tmp.makeScale(0.24, 0.4, 0.24).setPosition(cx + px, base + height + 0.2, cz + pz).toArray(stack, ns * 16);
        writeColour(sc, ns, GARRISON_PIP);
        ns++;
      }
      const hp = buf[o + BS_HP]!;
      if (hp < t.hp) {
        // A bar over a damaged building, facing the camera.
        const f = Math.max(0, Math.min(1, hp / t.hp));
        const bw = Math.min(3, t.w * 0.8);
        const by = base + height + 0.9;
        this.pos.set(cx, by, cz);
        const edge = this.playerColours[buf[o + BS_OWNER]!];
        if (edge) {
          this.scl.set(bw + BAR_EDGE, BAR_H + BAR_EDGE, 1);
          this.tmp.compose(this.pos, this.billboard, this.scl).toArray(hb, ne * 16);
          writeColour(hbc, ne++, edge);
        }
        this.scl.set(bw + 0.08, BAR_H + 0.08, 1);
        this.tmp.compose(this.pos, this.billboard, this.scl).toArray(hb, ne * 16);
        writeColour(hbc, ne++, BAR_BACK);
        this.pos.set(-bw / 2, 0, 0.01).applyQuaternion(this.billboard).add(this.scl.set(cx, by, cz));
        this.scl.set(Math.max(0.001, bw * f), BAR_H, 1);
        this.tmp.compose(this.pos, this.billboard, this.scl).toArray(hf, nh * 16);
        this.col.setHSL((f * 120) / 360, 0.85, 0.5);
        writeColour(hfc, nh, this.col);
        nh++;
      }
      if (!rising && (t.role === 'power' || t.role === 'radar' || t.role === 'refinery' || t.role === 'repair' || t.role === 'bank' || t.role === 'capstone')) {
        const tall = t.role === 'capstone' ? 3.4 : t.role === 'radar' ? 2.6 : t.role === 'power' ? 1.6 : t.role === 'repair' ? 1.5 : 1.0;
        const thick = t.role === 'radar' ? 0.18 : t.role === 'repair' ? 0.3 : 0.55;
        const count = t.role === 'power' || t.role === 'repair' || t.role === 'bank' ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const ox = count === 2 ? (k === 0 ? -0.35 : 0.35) * t.w * 0.5 : 0;
          this.tmp.makeScale(thick, tall, thick).setPosition(cx + ox, base + height, cz - h * 0.15).toArray(stack, ns * 16);
          writeColour(sc, ns, trim);
          ns++;
        }
      }
    }
    this.wires.count = nw;
    this.wires.visible = nw > 0;
    this.wires.instanceMatrix.needsUpdate = true;
    const done: [THREE.InstancedMesh, number][] = [
      [this.bodies, nb],
      [this.roofs, nb],
      [this.stacks, ns],
      [this.guns, ng],
    ];
    for (const [m, c] of [
      [this.bBarBacks, ne],
      [this.bBarFills, nh],
    ] as const) {
      m.count = c;
      m.instanceMatrix.needsUpdate = true;
    }
    this.bBarBacks.instanceColor!.needsUpdate = true;
    this.bBarFills.instanceColor!.needsUpdate = true;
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
      const base = this.heightAt(d.x, d.z);
      for (let p = 0; p < show; p++) {
        // Fixed scatter: golden-angle spiral inside the field.
        const a = p * 2.39996;
        const r = d.r * Math.sqrt((p + 0.5) / PILES_PER_FIELD);
        const s = 0.8 + ((p * 37) % 5) * 0.12;
        this.quat.setFromAxisAngle(UP, a);
        this.tmp.compose(this.pos.set(d.x + Math.cos(a) * r, base, d.z + Math.sin(a) * r), this.quat, this.scl.set(s, s, s));
        this.tmp.toArray(arr, k * 16);
        k++;
      }
    }
    this.piles.count = k;
    this.piles.instanceMatrix.needsUpdate = true;
  }

  /** The range circle shown now while placing a defense: centre and radius in tiles, or null. */
  get placingRange(): [number, number, number] | null {
    const m = this.rangeMark;
    return m.visible ? [m.position.x, m.position.z, this.rangeShown[2]] : null;
  }

  /** Shows or hides the see-through building used for placing, with its range if it fires. */
  setGhost(g: Ghost | null): void {
    const aimed = g && g.strike !== undefined ? BUILDINGS[g.type]!.strike : null;
    this.strikes.setAim(g && aimed ? { tx: g.tx, ty: g.ty, tiles: aimed.tiles } : null);
    if (!g || aimed) {
      this.ghostMesh.visible = false;
      this.rangeMark.visible = false;
      return;
    }
    const t = BUILDINGS[g.type]!;
    const cells = g.cells ?? [g.tx, g.ty];
    const n = Math.min(GHOST_MAX, cells.length >> 1);
    const height = buildingHeight(t);
    for (let k = 0; k < n; k++) {
      const x = cells[2 * k]! + t.w / 2;
      const z = cells[2 * k + 1]! + t.h / 2;
      this.tmp.makeScale(t.w, height, t.h).setPosition(x, this.heightAt(x, z), z);
      this.ghostMesh.setMatrixAt(k, this.tmp);
      this.ghostMesh.setColorAt(k, (g.fits ? g.fits[k] : g.ok) ? GHOST_OK : GHOST_BAD);
    }
    this.ghostMesh.count = n;
    this.ghostMesh.instanceMatrix.needsUpdate = true;
    this.ghostMesh.instanceColor!.needsUpdate = true;
    this.ghostMesh.visible = true;
    this.showRange(t, g.tx, g.ty);
  }

  /** The circle around a defense (how far it fires), a repair building (how far it mends), Catalyst Vats or a Scrubber Tower (how far it clears gas). */
  private showRange(t: BuildingType, tx: number, ty: number): void {
    const mends = helpsNear(t);
    const reach = (t.role === 'repair' || t.heals ? ECONOMY.bayRadius : mends ? t.scrubTiles * SUB : defenseReach(t)) / SUB;
    this.rangeMark.visible = reach > 0;
    if (reach > 0) {
      this.layRange(tx + t.w / 2, ty + t.h / 2, reach, !mends);
      for (const m of this.rangeMaterials) m.color.copy(mends ? RANGE_REPAIR : WEAPONS[t.weapon]!.ground ? RANGE_GROUND : RANGE_AIR);
    }
  }

  /** Lays the range circle on the ground round (x, z). From a plateau it reaches farther over low ground (`shoots`). */
  private layRange(x: number, z: number, reach: number, shoots: boolean): void {
    const [ox, oz, or] = this.rangeShown;
    if (ox === x && oz === z && or === reach) return;
    this.rangeShown = [x, z, reach];
    this.rangeMark.position.set(x, 0, z);
    const bonus = shoots && this.high(x, z) ? COMBAT.highGroundRange / SUB : 0;
    for (const part of this.rangeMark.children as THREE.Mesh[]) {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute;
      const share = part.geometry.getAttribute('share') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const a = share.getX(i);
        const c = Math.cos(a);
        const s = Math.sin(a);
        const far = bonus && !this.high(x + c * (reach + bonus), z + s * (reach + bonus)) ? reach + bonus : reach;
        const r = share.getY(i) * far;
        pos.setXYZ(i, c * r, this.heightAt(x + c * r, z + s * r) + 0.1, s * r);
      }
      pos.needsUpdate = true;
    }
  }

  /** What is marked now: buildings in red, units in red, buildings in blue. */
  get targets(): [number[], number[], number[]] {
    return [[...this.aimedBuildings], [...this.aimedUnits], [...this.enteredBuildings]];
  }

  /** Marks in red what the selected units were told to attack, and in blue the buildings and carriers (`boarded`) they are going into. */
  setTargets(buildings: ReadonlySet<number>, units: readonly number[], entered: ReadonlySet<number>, boarded: readonly number[] = []): void {
    this.aimedUnits = units;
    this.enteredUnits = boarded;
    const same = (a: ReadonlySet<number>, b: ReadonlySet<number>): boolean => a.size === b.size && [...a].every((v) => b.has(v));
    if (same(buildings, this.aimedBuildings) && same(entered, this.enteredBuildings)) return;
    this.aimedBuildings = buildings;
    this.enteredBuildings = entered;
    this.updateBuildings(this.lastBuildings);
  }

  /** Outlines the selected building and shows its rally point, or hides both with null. */
  setBuildingMark(m: BuildingMark | null): void {
    this.outline.visible = m !== null;
    // A selected repair building or Scrubber Tower shows its reach, unless a building being placed is showing its own.
    if (!this.ghostMesh.visible) {
      const t = m?.type === undefined ? undefined : BUILDINGS[m.type]!;
      if (m && t && helpsNear(t)) this.showRange(t, m.tx, m.ty);
      else this.rangeMark.visible = false;
    }
    const rally = m !== null && m.rallyX !== undefined && m.rallyZ !== undefined;
    this.rallyPole.visible = rally;
    this.rallyLine.visible = rally;
    if (!m) return;
    this.outline.scale.set(m.w + 0.2, m.height + 0.1, m.h + 0.2);
    const base = this.heightAt(m.tx + m.w / 2, m.ty + m.h / 2);
    this.outline.position.set(m.tx + m.w / 2, base, m.ty + m.h / 2);
    if (rally) {
      const at = this.heightAt(m.rallyX!, m.rallyZ!);
      this.rallyPole.position.set(m.rallyX!, at, m.rallyZ!);
      const pos = this.rallyLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setXYZ(0, m.tx + m.w / 2, base + 0.15, m.ty + m.h / 2);
      pos.setXYZ(1, m.rallyX!, at + 0.15, m.rallyZ!);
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
        const ex = events[e + 4]! / SUB;
        const ey = events[e + 5]! / SUB;
        if (unit >= 0 && unit < this.lastFire.length) this.lastFire[unit] = now;
        // A planted charge sits where it was put until it blows.
        const type = unit >= 0 && this.factions ? UNITS[this.drawFlags[unit]! >> FLAG_TYPE_SHIFT] : undefined;
        const charge = type && type.weapon >= 0 && WEAPONS[type.weapon]!.fuse > 0;
        // Weapons that chain are lightning from the start: a bolt, not a shell.
        // Of two weapons, the second is the one for aircraft.
        const fired = this.weaponOf(unit, (type && type.second >= 0 && this.airAt(ex, ey) > 0 ? type.second : type?.weapon) ?? -1);
        const from = this.heightAt(sx, sy) + (type && AIR_LOOKS.has(type.look) ? AIR_HEIGHT - 0.9 : type?.look === 'colossus' ? COLOSSUS_GUNS - TURRET_Y : 0);
        const to = this.heightAt(ex, ey) + (fired?.air ? this.airAt(ex, ey) : 0);
        if (fired && fired.pierce > 0) {
          // Right through, out to its full range.
          const far = fired.range / SUB / (Math.hypot(ex - sx, ey - sy) || 1);
          const [bx, bz] = [sx + (ex - sx) * Math.max(1, far), sy + (ey - sy) * Math.max(1, far)];
          this.boltList.push({ ax: sx, ay: from + 1.3, az: sy, bx, by: this.heightAt(bx, bz) + 0.7, bz, start: now, life: BEAM_MS, beam: true });
        } else if (fired && fired.chain > 0) {
          const up = unit < 0 ? 1.4 : type?.look === 'infantry' ? 0.5 : TURRET_Y;
          this.boltList.push({ ax: sx, ay: from + up, az: sy, bx: ex, by: to + 0.45, bz: ey, start: now });
        } else if (fired && fired.cone > 0) {
          this.spray(sx, from + (unit < 0 ? 1.4 : 0.55), sy, ex, to + 0.4, ey, fired.cone * ANGLE_TO_RAD, now, fired.slow > 0 ? CONCRETE : undefined);
        } else if (fired && fired.melee > 0) {
          // A blow, not a shot: only the hit shows.
          this.blastList.push({ x: ex, y: ey, z: to + 0.5, start: now, size: 0.3 });
        } else if (charge) this.shellList.push({ sx: ex, sy: ey, ex, ey, from: to, to, start: now, dur: events[e + 6]! * TICK_MS });
        else this.shellList.push({ sx, sy, ex, ey, from, to, start: now, dur: events[e + 6]! * TICK_MS });
        // Acid bursts into green drops where it lands.
        if (fired && fired.corrode > 0) this.splash(ex, to, ey, now + events[e + 6]! * TICK_MS);
        if (!fired || (fired.cone === 0 && !fired.melee)) this.flashList.push({ x: sx, y: sy, z: from + (unit < 0 ? 1.4 : type?.look === 'infantry' ? 0.5 : TURRET_Y + 0.03), start: now });
      } else if (type === EV_ARC) {
        const [ax, az, bx, bz] = [1, 2, 3, 4].map((k) => events[e + k]! / SUB) as [number, number, number, number];
        this.boltList.push({ ax, ay: this.heightAt(ax, az) + this.airAt(ax, az) + 0.45, az, bx, by: this.heightAt(bx, bz) + this.airAt(bx, bz) + 0.45, bz, start: now });
      } else if (type === EV_STRIKE) {
        const strike = events[e + 5] === STRIKE_HIT ? BUILDINGS[events[e + 1]!]?.strike : null;
        if (strike) this.strikeHits(strike.kind, events[e + 2]! / SUB, events[e + 3]! / SUB, strike.tiles, now);
      } else if (type === EV_BURROW) {
        this.earth(events[e + 2]! / SUB, events[e + 3]! / SUB, events[e + 4] === 1 ? 0.7 : 1.3, now);
      } else if (type === EV_LEAP) {
        const dur = events[e + 6]! * TICK_MS;
        this.leaps.set(events[e + 1]!, { start: now, dur });
        this.earth(events[e + 4]! / SUB, events[e + 5]! / SUB, 1, now + dur);
      } else if (type === EV_PATCH) {
        const [x, z, bx, bz] = [2, 3, 4, 5].map((k) => events[e + k]! / SUB) as [number, number, number, number];
        for (let k = 0; k < 3; k++) {
          this.puffList.push({ ax: x, ay: this.heightAt(x, z) + 0.9, az: z, bx, by: this.heightAt(bx, bz) + 0.8, bz, start: now + k * 160, life: SPRAY_MS * 1.5, size: 0.6, colour: CONCRETE });
        }
      } else if (type === EV_PULSE) {
        const [x, z, r] = [2, 3, 4].map((k) => events[e + k]! / SUB) as [number, number, number];
        const y = this.heightAt(x, z) + 0.6;
        for (let k = 0; k < PULSE_BOLTS; k++) {
          const a = (k / PULSE_BOLTS) * 2 * Math.PI;
          this.boltList.push({ ax: x, ay: y, az: z, bx: x + Math.cos(a) * r, by: y, bz: z + Math.sin(a) * r, start: now, life: PULSE_MS });
        }
      } else if (type === EV_DESTROYED) {
        const lost = this.factions ? UNITS[events[e + 4]!] : undefined;
        const small = lost?.look === 'infantry';
        const x = events[e + 2]! / SUB;
        const y = events[e + 3]! / SUB;
        this.blastList.push({ x, y, z: this.heightAt(x, y) + (lost && AIR_LOOKS.has(lost.look) ? AIR_HEIGHT : small ? 0.3 : 0.6), start: now, size: small ? 0.45 : 1 });
      } else if (type === EV_BUILDING_LOST) {
        const o = events[e + 1]! * BUILDING_STRIDE;
        const t = BUILDINGS[events[e + 2]!];
        if (t && o + BUILDING_STRIDE <= this.lastBuildings.length) {
          const x = this.lastBuildings[o + BS_TX]! + t.w / 2;
          const y = this.lastBuildings[o + BS_TY]! + t.h / 2;
          this.blastList.push({ x, y, z: this.heightAt(x, y) + 1, start: now, size: Math.min(3, Math.max(t.w, t.h) * 0.8) });
        }
      }
    }
  }

  /** Earth thrown up round (x, z), `size` tiles wide or so. */
  private earth(x: number, z: number, size: number, start: number): void {
    const y = this.heightAt(x, z);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4;
      const r = size * (k % 3 === 0 ? 0.5 : 1.3);
      this.puffList.push({ ax: x, ay: y + 0.1, az: z, bx: x + Math.cos(a) * r, by: y + size * (k % 3 === 0 ? 1.3 : 0.6), bz: z + Math.sin(a) * r, start, life: EARTH_MS, size: size * 1.2, colour: EARTH });
    }
  }

  /** Puffs fanned over a spray's cone (`half` to each side, in radians). */
  private spray(ax: number, ay: number, az: number, x: number, y: number, z: number, half: number, now: number, colour?: THREE.Color): void {
    const far = Math.hypot(x - ax, z - az);
    const way = Math.atan2(z - az, x - ax);
    for (let k = 0; k < SPRAY_PUFFS; k++) {
      const a = way + ((2 * k) / (SPRAY_PUFFS - 1) - 1) * half * 0.8;
      const d = far * (k % 2 ? 0.75 : 1);
      this.puffList.push({ ax, ay, az, bx: ax + Math.cos(a) * d, by: y, bz: az + Math.sin(a) * d, start: now + k * 25, life: SPRAY_MS, size: 0.45 + far * 0.2, ...(colour && { colour }) });
    }
  }

  /** Wrecks in sight (WRECK_STRIDE values each) at rules update `tick`, or null for none. */
  setWrecks(buf: Int32Array | null, tick: number): void {
    const m = this.wrecks.instanceMatrix.array as Float32Array;
    const n = buf ? Math.min(MAX_WRECKS, buf.length / WRECK_STRIDE) : 0;
    for (let k = 0; k < n; k++) {
      const o = k * WRECK_STRIDE;
      const x = buf![o]! / SUB;
      const z = buf![o + 1]! / SUB;
      // Every wreck lies its own way, tilted.
      const a = (buf![o]! * 31 + buf![o + 1]!) % 6.283;
      const sink = Math.min(1, (buf![o + 3]! - tick) / WRECK_SINK_TICKS);
      writeYaw(m, k, Math.cos(a), Math.sin(a), x, this.heightAt(x, z) - 0.12 - (1 - sink) * 0.5, z, 0.16, -0.1);
    }
    this.wrecks.count = n;
    this.wrecks.visible = n > 0;
    this.wrecks.instanceMatrix.needsUpdate = true;
  }

  /** Drops of acid thrown up round a spot. */
  private splash(x: number, y: number, z: number, start: number): void {
    for (let k = 0; k < 4; k++) {
      const a = k * 1.571 + x;
      this.puffList.push({ ax: x, ay: y + 0.2, az: z, bx: x + Math.cos(a) * 0.55, by: y + 0.7, bz: z + Math.sin(a) * 0.55, start, life: SPLASH_MS, size: 0.8 });
    }
  }

  /** The gas in sight (GAS_STRIDE values a tile), or null for none. */
  setGas(buf: Int32Array | null): void {
    for (const p of this.gasTiles.values()) p.goal = 0;
    for (let o = 0; buf && o < buf.length; o += GAS_STRIDE) {
      const goal = Math.min(1, buf[o + 1]! / GAS_THIN_TICKS);
      const p = this.gasTiles.get(buf[o]!);
      if (p) p.goal = goal;
      else this.gasTiles.set(buf[o]!, { goal, now: 0 });
    }
  }

  /** Capstone strikes under way (STRIKE_STRIDE values each) at rules update `tick`, or null for none. Call after setGas. */
  setStrikes(buf: Int32Array | null, tick: number, now: number): void {
    this.strikes.set(buf, tick, now);
    // A plume is drawn like other gas, for everybody.
    this.strikes.plumes(now, (tx, ty) => {
      const c = ty * this.mapWidth + tx;
      const p = this.gasTiles.get(c);
      if (p) p.goal = 1;
      else this.gasTiles.set(c, { goal: 1, now: 0 });
    });
  }

  /** Strikes marked on the ground, with one being aimed. */
  get strikesShown(): number {
    return this.strikes.shown;
  }

  /** A Capstone's strike hits the square of `n` tiles round (x, z). */
  private strikeHits(kind: string, x: number, z: number, n: number, now: number): void {
    const y = this.heightAt(x, z);
    if (kind === 'quake') {
      // Pile after pile, from one corner to the other.
      for (let k = 0; k < 16; k++) {
        const [px, pz] = [x + ((k % 4) - 1.5) * (n / 4), z + (Math.floor(k / 4) - 1.5) * (n / 4)];
        const start = now + ((k * 7) % 16) * 45;
        this.earth(px, pz, 1.5, start);
        this.blastList.push({ x: px, y: pz, z: this.heightAt(px, pz) + 0.4, start, size: 0.9 });
      }
    } else if (kind === 'slug') {
      this.blastList.push({ x, y: z, z: y + 0.6, start: now, size: 3.2 });
      for (let k = 0; k < 8; k++) this.earth(x + Math.cos(k * 0.785) * n * 0.55, z + Math.sin(k * 0.785) * n * 0.55, 1.6, now + 60);
    } else if (kind === 'blackout') {
      this.boltList.push({ ax: x, ay: y + 22, az: z, bx: x, by: y + 0.4, bz: z, start: now, life: PULSE_MS * 1.5 });
      for (let ring = 0; ring < 3; ring++) {
        for (let k = 0; k < PULSE_BOLTS; k++) {
          const a = ((k + ring / 3) / PULSE_BOLTS) * 2 * Math.PI;
          const far = (n / 2) * (0.6 + ring * 0.35);
          this.boltList.push({ ax: x, ay: y + 0.8, az: z, bx: x + Math.cos(a) * far, by: y + 0.6, bz: z + Math.sin(a) * far, start: now + ring * 140, life: PULSE_MS });
        }
      }
    } else {
      for (let k = 0; k < 24; k++) {
        const a = k * 2.4;
        const r = (n / 2) * Math.sqrt((k + 1) / 24);
        this.puffList.push({ ax: x, ay: y + 3, az: z, bx: x + Math.cos(a) * r, by: y + 0.8, bz: z + Math.sin(a) * r, start: now + k * 15, life: EARTH_MS * 1.4, size: 2.4 });
      }
    }
  }

  /** Wrecks drawn. */
  get wrecksShown(): number {
    return this.wrecks.count;
  }

  /** Tiles with gas drawn on them. */
  get gasShown(): number {
    return this.gasTiles.size;
  }

  /** The weapon behind a shot: of unit `by`'s type, or of building -1 - by. */
  /** How far above the ground a shot that ends at (x, z) must go to meet the aircraft there: 0 without one. */
  private airAt(x: number, z: number): number {
    return this.flying.some((u) => Math.abs(this.drawX[u]! - x) < AIR_HIT && Math.abs(this.drawZ[u]! - z) < AIR_HIT) ? AIR_HEIGHT - 0.45 : 0;
  }

  private weaponOf(by: number, weapon: number): (typeof WEAPONS)[number] | undefined {
    const id = -1 - by;
    if (by >= 0) return WEAPONS[weapon];
    return WEAPONS[BUILDINGS[this.lastBuildings[id * BUILDING_STRIDE + BS_TYPE] ?? -1]?.weapon ?? -1];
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
    const cm = this.carriers.instanceMatrix.array as Float32Array;
    const nm = this.bins.instanceMatrix.array as Float32Array;
    const cmc = this.carriers.instanceColor!.array as Float32Array;
    const nmc = this.bins.instanceColor!.array as Float32Array;
    const sm = this.soldiers.instanceMatrix.array as Float32Array;
    const smc = this.soldiers.instanceColor!.array as Float32Array;
    const em = this.helmets.instanceMatrix.array as Float32Array;
    const emc = this.helmets.instanceColor!.array as Float32Array;
    const rm = this.rifles.instanceMatrix.array as Float32Array;
    const lm = this.legs.instanceMatrix.array as Float32Array;
    const dm = this.banks.instanceMatrix.array as Float32Array;
    const km = this.canisters.instanceMatrix.array as Float32Array;
    const kmc = this.canisters.instanceColor!.array as Float32Array;
    const air = { gyro: 0, drone: 0, duster: 0, crane: 0 };
    let nf = 0;
    let nr = 0;
    this.flying.length = 0;
    this.drawAir.fill(0, 0, count);
    this.drawTall.fill(0, 0, count);
    const bigs: Record<BigLook, number> = { borer: 0, colossus: 0, railgun: 0 };
    const shake = now - this.lastEarth >= EARTH_MS / 2;
    if (shake) this.lastEarth = now;
    let nk = 0;
    let nd = 0;
    let nc = 0;
    let nb = 0;
    let ns = 0;
    let nl = 0;
    let k = 0;
    const body = this.col;
    for (let i = 0; i < count; i++) {
      const o = i * UNIT_STRIDE;
      const flags = next[o + U_FLAGS]!;
      const state = next[o + U_STATE]!;
      // A soldier inside a building isn't drawn, picked or selected.
      if (!(flags & FLAG_ALIVE) || state & STATE_INSIDE) {
        this.drawFlags[i] = 0;
        // The player's own Tunnel Boring Machine: the ground stirs where it is going to come up.
        if (flags & FLAG_ALIVE && state & STATE_BURIED && shake) this.earth(next[o + U_X]! / SUB, next[o + U_Y]! / SUB, 0.35, now);
        continue;
      }
      const type = UNITS[flags >> FLAG_TYPE_SHIFT];
      const team = (flags >> FLAG_OWNER_SHIFT) & 3;
      // Don't slide a unit that just came back from its old spot.
      const smooth = samePrev && (prev[o + U_FLAGS]! & FLAG_ALIVE) !== 0 && !(prev[o + U_STATE]! & STATE_INSIDE);
      const nx = next[o + U_X]! / SUB;
      const ny = next[o + U_Y]! / SUB;
      const x = smooth ? lerp(prev[o + U_X]! / SUB, nx, t) : nx;
      const y = smooth ? lerp(prev[o + U_Y]! / SUB, ny, t) : ny;
      const hull = smooth ? lerpAngle(prev[o + U_HULL]!, next[o + U_HULL]!, t) : next[o + U_HULL]!;
      const turret = smooth ? lerpAngle(prev[o + U_TURRET]!, next[o + U_TURRET]!, t) : next[o + U_TURRET]!;
      const ha = hull * ANGLE_TO_RAD;
      this.drawX[i] = x;
      this.drawZ[i] = y;
      const g = this.heightAt(x, y);
      this.drawY[i] = g;
      // How the ground slopes here (on a ramp): vehicles lie along it.
      const slopeX = this.heights ? this.heightAt(x + 0.5, y) - this.heightAt(x - 0.5, y) : 0;
      const slopeZ = this.heights ? this.heightAt(x, y + 0.5) - this.heightAt(x, y - 0.5) : 0;
      this.drawFlags[i] = flags;
      const faction = type?.faction ?? -1;
      this.unitColour(faction, team, body);
      if (state & STATE_CORRODED) body.lerp(CORRODED, 0.55);
      if (state & STATE_SLOWED) body.lerp(CONCRETE, 0.6);
      if (state & STATE_OFF) body.lerp(SWITCHED_OFF, 0.7);
      if (state & STATE_OVERDRIVE) body.lerp(type?.ability === 'stim' ? STIM_GLOW : type?.ability === 'gasTrail' ? GAS_TRAIL_GLOW : OVERDRIVE_GLOW, 0.55);
      const trim = this.playerColours[team] ?? FACTION_TRIMS[faction] ?? TEAM_COLOURS[team ? 1 : 0]!;
      if (state & STATE_OFF) {
        const beat = Math.floor(now / SPARK_EVERY_MS + i * 0.37);
        if (beat !== this.sparks[i]) {
          this.sparks[i] = beat;
          const a = beat * 2.4;
          this.boltList.push({ ax: x, ay: g + 1.1, az: y, bx: x + Math.cos(a) * 0.7, by: g + 0.4, bz: y + Math.sin(a) * 0.7, start: now });
        }
      }
      if (type && AIR_LOOKS.has(type.look)) {
        const look = type.look as AirLook;
        if (nf >= MAX_IN_MATCH) continue;
        const [c, s] = [Math.cos(ha), Math.sin(ha)];
        // It bobs a little, each in its own time.
        const up = g + AIR_HEIGHT + Math.sin(now / 420 + i) * 0.06;
        this.drawY[i] = g + AIR_HEIGHT - 0.4;
        this.drawAir[i] = 1;
        this.flying.push(i);
        const mesh = this.aircraft[look];
        writeYaw(mesh.instanceMatrix.array as Float32Array, air[look], c, s, x, up, y);
        writeColour(mesh.instanceColor!.array as Float32Array, air[look]++, body);
        const fin = FIN_AT[look];
        writeYaw(this.fins.instanceMatrix.array as Float32Array, nf, c, s, x + c * fin, up + (look === 'crane' ? 0.3 : 0.1), y + s * fin);
        writeColour(this.fins.instanceColor!.array as Float32Array, nf, trim);
        writeYaw(this.airShadows.instanceMatrix.array as Float32Array, nf++, 1, 0, x, g, y, slopeX, slopeZ);
        const spin = (now / 1000) * ROTOR_TURNS * 2 * Math.PI + i;
        for (const [rx, ry, rz, size] of ROTORS[look]) {
          writeYawScaled(this.rotors.instanceMatrix.array as Float32Array, nr++, Math.cos(spin), Math.sin(spin), x + c * rx - s * rz, up + ry, y + s * rx + c * rz, size);
        }
        if (look === 'crane' && nc < MAX_IN_MATCH) {
          // A vehicle hangs below it, or else the Pillbox it has ready.
          if (state >> STATE_VEHICLES_SHIFT > 0) {
            writeYaw(cm, nc, c, s, x, up - 1.3, y);
            writeColour(cmc, nc++, body);
          } else if (next[o + U_COOL] === 0 && nb < MAX_IN_MATCH) {
            writeYaw(nm, nb, c, s, x + c * 0.15, up - 1.5, y + s * 0.15);
            writeColour(nmc, nb++, CONCRETE);
          }
        }
        continue;
      }
      if (type && BIG_LOOKS.has(type.look)) {
        const look = type.look as BigLook;
        const n = bigs[look]++;
        if (n >= MAX_IN_MATCH) continue;
        const { base, top, mark } = this.big[look];
        const tm = top.instanceMatrix.array as Float32Array;
        const [c, s] = [Math.cos(ha), Math.sin(ha)];
        const [tcos, tsin] = [Math.cos(turret * ANGLE_TO_RAD), Math.sin(turret * ANGLE_TO_RAD)];
        this.drawTall[i] = TALL[look]!;
        writeYaw(base.instanceMatrix.array as Float32Array, n, c, s, x, g, y, slopeX, slopeZ);
        if (look === 'borer') {
          const spin = (now / 1000) * CUTTER_TURNS * 2 * Math.PI + i;
          this.quat.setFromAxisAngle(UP, -ha).multiply(this.roll.setFromAxisAngle(ALONG, spin));
          this.tmp.compose(this.pos.set(x + c * 0.95, g + 0.85, y + s * 0.95), this.quat, this.scl.set(1, 1, 1)).toArray(tm, n * 16);
        } else {
          const age = now - this.lastFire[i]!;
          const recoil = age < RECOIL_MS ? RECOIL_DIST * (1 - age / RECOIL_MS) : 0;
          writeYaw(tm, n, tcos, tsin, x - tcos * recoil, g, y - tsin * recoil);
        }
        const turned = look !== 'borer';
        writeYaw(mark.instanceMatrix.array as Float32Array, n, turned ? tcos : c, turned ? tsin : s, x, g, y);
        writeColour(base.instanceColor!.array as Float32Array, n, look === 'colossus' ? DARK_STEEL : body);
        writeColour(top.instanceColor!.array as Float32Array, n, look === 'colossus' ? body : look === 'borer' ? STEEL : DARK_STEEL);
        writeColour(mark.instanceColor!.array as Float32Array, n, trim);
        continue;
      }
      if (type && type.look === 'carrier') {
        // A chassis like a harvester's, with two gas tanks on its back.
        if (nc < MAX_IN_MATCH) {
          writeYaw(cm, nc, Math.cos(ha), Math.sin(ha), x, g, y, slopeX, slopeZ);
          writeYaw(km, nk, Math.cos(ha), Math.sin(ha), x, g, y, slopeX, slopeZ);
          writeColour(cmc, nc++, body);
          writeColour(kmc, nk++, trim);
        }
        continue;
      }
      if (type && (type.role === 'harvester' || type.look === 'harvester')) {
        if (nc < MAX_IN_MATCH) {
          writeYaw(cm, nc, Math.cos(ha), Math.sin(ha), x, g, y, slopeX, slopeZ);
          writeYaw(nm, nb, Math.cos(ha), Math.sin(ha), x, g, y, slopeX, slopeZ);
          writeColour(cmc, nc, body);
          writeColour(nmc, nb++, trim);
          nc++;
        }
        continue;
      }
      if (type && type.look === 'infantry') {
        // Soldiers face where they aim.
        if (ns < MAX_IN_MATCH) {
          const ta = turret * ANGLE_TO_RAD;
          const leap = this.leaps.get(i);
          const p = leap ? (now - leap.start) / leap.dur : 1;
          if (leap && p >= 1) this.leaps.delete(i);
          const g = this.heightAt(x, y) + (p < 1 ? Math.sin(Math.max(0, p) * Math.PI) * LEAP_HEIGHT : 0);
          if (type.radius > 450) this.drawTall[i] = 1.1 + g - this.drawY[i]!;
          const big = type.radius > 450 ? APEX_SIZE : type.radius > 320 ? 1.7 : type.radius > 260 ? 1.25 : 1;
          writeYawScaled(sm, ns, Math.cos(ta), Math.sin(ta), x, g, y, big);
          writeYawScaled(em, ns, Math.cos(ta), Math.sin(ta), x, g, y, big);
          // Fists need no rifle.
          writeYawScaled(rm, ns, Math.cos(ta), Math.sin(ta), x, g, y, WEAPONS[type.weapon]?.melee ? 0 : big);
          writeColour(smc, ns, body);
          writeColour(emc, ns, trim);
          if (state & STATE_DUG) writeYaw(dm, nd++, 1, 0, x, g, y, slopeX, slopeZ);
          ns++;
        }
        continue;
      }
      const lift = type && (type.look === 'mech' || type.look === 'artilleryMech') ? 0.55 : 0;
      // Artillery points its barrel at the sky.
      const raise = state & STATE_OFF ? -0.15 : type && (type.look === 'artillery' || type.look === 'artilleryMech') ? 0.6 : 0;
      if (lift && nl < MAX_IN_MATCH) {
        writeYaw(lm, nl, Math.cos(ha), Math.sin(ha), x, g, y);
        nl++;
      }
      const ta = turret * ANGLE_TO_RAD;
      const tcos = Math.cos(ta);
      const tsin = Math.sin(ta);
      writeYaw(h, k, Math.cos(ha), Math.sin(ha), x, g + lift, y, slopeX, slopeZ);
      writeYaw(tu, k, tcos, tsin, x, g + lift, y, slopeX, slopeZ);
      const age = now - this.lastFire[i]!;
      const recoil = age < RECOIL_MS ? RECOIL_DIST * (1 - age / RECOIL_MS) : 0;
      writeYaw(b, k, tcos, tsin, x - tcos * recoil, g + lift - raise * TURRET_Y * 0.4, y - tsin * recoil, slopeX + raise * tcos, slopeZ + raise * tsin);
      writeColour(hc, k, body);
      writeColour(tc, k, this.factions ? trim : body);
      writeColour(bc, k, body);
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
      [this.carriers, nc],
      [this.bins, nb],
      [this.canisters, nk],
      [this.soldiers, ns],
      [this.helmets, ns],
      [this.rifles, ns],
      [this.legs, nl],
      [this.banks, nd],
      [this.aircraft.gyro, air.gyro],
      [this.aircraft.drone, air.drone],
      [this.aircraft.duster, air.duster],
      [this.aircraft.crane, air.crane],
      [this.fins, nf],
      [this.airShadows, this.shadows ? 0 : nf],
      [this.rotors, nr],
      ...(['borer', 'colossus', 'railgun'] as const).flatMap((look) => (['base', 'top', 'mark'] as const).map((part) => [this.big[look][part], Math.min(bigs[look], MAX_IN_MATCH)] as const)),
    ] as const) {
      m.count = c;
      // Skip empty kinds entirely (no draw call or shadow pass for them).
      m.visible = c > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.updateSelection(next, count);
    this.glideFog(FOG_STEP);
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

  /** Whether unit i of the player's is being mended, by Field Maintenance or beside a repair building: its health bar shows. */
  private underRepair(i: number, next: Int32Array): boolean {
    if (this.drawFlags[i]! & FLAG_TEAM) return false;
    if (next[i * UNIT_STRIDE + U_STATE]! & STATE_MENDING) return true;
    if (this.bays.length === 0) return false;
    const type = next[i * UNIT_STRIDE + U_FLAGS]! >> FLAG_TYPE_SHIFT;
    if (!UNITS[type] || !isVehicle(type) || next[i * UNIT_STRIDE + U_HP]! >= fullHp(type, next[i * UNIT_STRIDE + U_STATE]! & STATE_RANK, (next[i * UNIT_STRIDE + U_STATE]! & STATE_PLATED) !== 0)) return false;
    return this.bays.some(([x, z]) => Math.hypot(this.drawX[i]! - x, this.drawZ[i]! - z) <= ECONOMY.bayRadius / SUB);
  }

  private updateSelection(next: Int32Array, count: number): void {
    this.billboard.copy(this.camera.quaternion);
    const ring = this.rings.instanceMatrix.array as Float32Array;
    const back = this.barBacks.instanceMatrix.array as Float32Array;
    const backCol = this.barBacks.instanceColor!.array as Float32Array;
    const fill = this.barFills.instanceMatrix.array as Float32Array;
    const fillCol = this.barFills.instanceColor!.array as Float32Array;
    let k = 0;
    let backs = 0;
    let picked = 0;
    let ranks = 0;
    let aboard = 0;
    const pip = this.pips.instanceMatrix.array as Float32Array;
    const chev = this.chevrons.instanceMatrix.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const rank = this.drawFlags[i]! & FLAG_ALIVE ? next[i * UNIT_STRIDE + U_STATE]! & STATE_RANK : 0;
      for (let c = 0; c < rank; c++) {
        this.pos.set(this.drawX[i]!, this.drawY[i]! + this.drawTall[i]! + BAR_Y + 0.35 + c * 0.24, this.drawZ[i]!);
        this.tmp.compose(this.pos, this.billboard, this.scl.set(1, 1, 1)).toArray(chev, ranks++ * 16);
      }
      const held = this.drawFlags[i]! & FLAG_ALIVE ? next[i * UNIT_STRIDE + U_STATE]! : 0;
      // (A vehicle can be seen hanging below its crane.)
      const load = ((held >> STATE_LOAD_SHIFT) & STATE_LOAD) + (this.drawAir[i] ? 0 : held >> STATE_VEHICLES_SHIFT);
      for (let c = 0; c < load && aboard < MAX_IN_MATCH; c++) {
        // A row of pips under the health bar.
        this.pos.set((c - (load - 1) / 2) * 0.28, 0, 0).applyQuaternion(this.billboard);
        this.pos.x += this.drawX[i]!;
        this.pos.y += this.drawY[i]! + this.drawTall[i]! + BAR_Y - 0.36;
        this.pos.z += this.drawZ[i]!;
        this.tmp.compose(this.pos, this.billboard, this.scl.set(1, 1, 1)).toArray(pip, aboard++ * 16);
      }
      if (!(this.drawFlags[i]! & FLAG_ALIVE) || (!this.selected[i] && !this.underRepair(i, next))) continue;
      const x = this.drawX[i]!;
      const z = this.drawZ[i]!;
      const g = this.drawY[i]!;
      if (this.selected[i]) this.layRing(ring, picked++, x, g, z, this.drawAir[i] === 1);
      const bar = g + this.drawTall[i]! + BAR_Y;
      this.pos.set(x, bar, z);
      const edge = this.playerColours[(this.drawFlags[i]! >> FLAG_OWNER_SHIFT) & 3];
      if (edge) {
        this.scl.set(BAR_W + BAR_EDGE, BAR_H + BAR_EDGE, 1);
        this.tmp.compose(this.pos, this.billboard, this.scl).toArray(back, backs * 16);
        writeColour(backCol, backs++, edge);
      }
      this.scl.set(BAR_W + 0.08, BAR_H + 0.08, 1);
      this.tmp.compose(this.pos, this.billboard, this.scl).toArray(back, backs * 16);
      writeColour(backCol, backs++, BAR_BACK);
      const type = UNITS[next[i * UNIT_STRIDE + U_FLAGS]! >> FLAG_TYPE_SHIFT];
      const maxHp = !type || type.index === 0 ? CONFIG.tank.hp : fullHp(type.index, rank, (next[i * UNIT_STRIDE + U_STATE]! & STATE_PLATED) !== 0);
      const f = Math.max(0, Math.min(1, next[i * UNIT_STRIDE + U_HP]! / maxHp));
      // Start the fill at the bar's left edge, measured along the camera's right.
      this.pos.set(-BAR_W / 2, 0, 0.01).applyQuaternion(this.billboard).add(this.scl.set(x, bar, z));
      this.scl.set(Math.max(0.001, BAR_W * f), BAR_H, 1);
      this.tmp.compose(this.pos, this.billboard, this.scl).toArray(fill, k * 16);
      this.col.setHSL((f * 120) / 360, 0.85, 0.5);
      fillCol[k * 3] = this.col.r;
      fillCol[k * 3 + 1] = this.col.g;
      fillCol[k * 3 + 2] = this.col.b;
      k++;
    }
    this.pips.count = aboard;
    this.pips.visible = aboard > 0;
    this.pips.instanceMatrix.needsUpdate = true;
    this.chevrons.count = ranks;
    this.chevrons.visible = ranks > 0;
    this.chevrons.instanceMatrix.needsUpdate = true;
    for (const m of [this.rings, this.barBacks, this.barFills]) {
      m.count = m === this.rings ? picked : m === this.barBacks ? backs : k;
      m.instanceMatrix.needsUpdate = true;
    }
    this.barBacks.instanceColor!.needsUpdate = true;
    this.barFills.instanceColor!.needsUpdate = true;
    this.ringUnits(this.targetRings, this.aimedUnits);
    this.ringUnits(this.enterRings, this.enteredUnits);
  }

  /** Rings of `mesh` under the living units among `units`. */
  private ringUnits(mesh: THREE.InstancedMesh, units: readonly number[]): void {
    const arr = mesh.instanceMatrix.array as Float32Array;
    let n = 0;
    for (const u of units) {
      if (n < mesh.instanceMatrix.count && this.drawFlags[u]! & FLAG_ALIVE) this.layRing(arr, n++, this.drawX[u]!, this.drawY[u]!, this.drawZ[u]!, this.drawAir[u] === 1);
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** A ring flat on the ground round a unit, along the slope on a ramp; level round an aircraft. */
  private layRing(arr: Float32Array, k: number, x: number, y: number, z: number, level = false): void {
    if (level) {
      writeYaw(arr, k, 1, 0, x, y, z);
      return;
    }
    writeYaw(arr, k, 1, 0, x, y, z, this.heightAt(x + 0.5, z) - this.heightAt(x - 0.5, z), this.heightAt(x, z + 0.5) - this.heightAt(x, z - 0.5));
  }

  render(): void {
    if (Math.max(this.mapWidth, this.mapHeight) > CONFIG.map.tiles) {
      this.aimSun(Math.round(this.rig.focusX / SUN_STEP) * SUN_STEP, Math.round((this.rig.focusZ - 20) / SUN_STEP) * SUN_STEP);
    }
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
    this.boltList = [];
    this.puffList = [];
    this.leaps.clear();
    this.gasTiles.clear();
    this.flashList = [];
    this.blastList = [];
    this.lastFire.fill(-1e9);
    this.markerList = [];
    this.queueSpots = [];
    this.strikes.set(null, 0, 0);
    this.setGhost(null);
    this.setBuildingMark(null);
    this.setTargets(new Set(), [], new Set());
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
      const z = lerp(s.from + TURRET_Y + 0.03, s.to + 0.45, p) + Math.sin(p * Math.PI) * 0.4;
      writeYaw(ms, k, dx / len, dy / len, lerp(s.sx, s.ex, p), z, lerp(s.sy, s.ey, p));
      k++;
    }
    this.shells.count = k;
    this.shells.instanceMatrix.needsUpdate = true;

    // Lightning: jagged pieces from end to end, taking a new shape every few moments.
    this.boltList = this.boltList.filter((s) => now - s.start < (s.life ?? BOLT_MS)).slice(-MAX_BOLTS);
    const zz = this.bolts.instanceMatrix.array as Float32Array;
    k = 0;
    for (const s of this.boltList) {
      const shape = Math.floor(now / BOLT_FLICKER_MS) * 7.3 + s.ax * 3.1 + s.bz * 5.7;
      const thick = 0.13 * (1 - (0.6 * (now - s.start)) / (s.life ?? BOLT_MS));
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
      if (s.beam) {
        writeBeam(zz, k++, s.ax, s.ay, s.az, s.bx, s.by, s.bz, thick * 1.8);
        continue;
      }
      let [px, py, pz] = [s.ax, s.ay, s.az];
      for (let part = 1; part <= BOLT_PARTS; part++) {
        const p = part / BOLT_PARTS;
        const off = part === BOLT_PARTS ? 0 : Math.sin(shape + part * 2.4) * Math.min(0.45, len * 0.12);
        const x = lerp(s.ax, s.bx, p) - ((s.bz - s.az) / len) * off;
        const y = lerp(s.ay, s.by, p) + Math.abs(off) * 0.8;
        const z = lerp(s.az, s.bz, p) + ((s.bx - s.ax) / len) * off;
        writeBeam(zz, k++, px, py, pz, x, y, z, thick);
        [px, py, pz] = [x, y, z];
      }
    }
    this.bolts.count = k;
    this.bolts.visible = k > 0;
    this.bolts.instanceMatrix.needsUpdate = true;

    this.drawGas(now);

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
      this.tmp.makeScale(s, 1, s).setPosition(m.x, this.heightAt(m.x, m.z), m.z).toArray(mm, k * 16);
      // Fade toward the ground colour as it shrinks.
      const fade = 1 - p * 0.6;
      mc[k * 3] = m.colour.r * fade;
      mc[k * 3 + 1] = m.colour.g * fade;
      mc[k * 3 + 2] = m.colour.b * fade;
      k++;
    }
    for (const q of this.queueSpots) {
      if (k >= MAX_MARKERS) break;
      this.tmp.makeScale(1, 1, 1).setPosition(q.x, this.heightAt(q.x, q.z), q.z).toArray(mm, k * 16);
      mc[k * 3] = this.queueColour.r;
      mc[k * 3 + 1] = this.queueColour.g;
      mc[k * 3 + 2] = this.queueColour.b;
      k++;
    }
    this.markers.count = k;
    this.markers.instanceMatrix.needsUpdate = true;
    this.markers.instanceColor!.needsUpdate = true;
  }

  /** Gas on the ground as soft puffs that drift a little, and the puffs in the air. */
  private drawGas(now: number): void {
    makeRoom(this.gas, this.gasTiles.size);
    const gm = this.gas.instanceMatrix.array as Float32Array;
    const gc = this.gas.instanceColor!.array as Float32Array;
    let k = 0;
    for (const [c, p] of this.gasTiles) {
      p.now += (p.goal - p.now) * GAS_GLIDE;
      if (p.goal === 0 && p.now < 0.04) {
        this.gasTiles.delete(c);
        continue;
      }
      // Every tile's puff has its own place, size, shade and pace.
      const own = (c * 7919) % 97;
      const sway = now * 0.0007 + own;
      const x = (c % this.mapWidth) + 0.5 + Math.sin(sway) * 0.3;
      const z = Math.floor(c / this.mapWidth) + 0.5 + Math.cos(sway * 0.8) * 0.3;
      const s = GAS_SIZE * p.now * (0.85 + (own % 7) * 0.05);
      this.quat.setFromAxisAngle(FORWARD, own + now * 0.0002 * (own % 2 ? 1 : -1)).premultiply(this.billboard);
      this.tmp.compose(this.pos.set(x, this.heightAt(x, z) + 0.75 + (own % 5) * 0.05, z), this.quat, this.scl.set(s, s, s)).toArray(gm, k * 16);
      writeColour(gc, k++, this.col.copy(GAS_DARK).lerp(GAS_LIGHT, (own % 11) / 10));
    }
    this.strikes.draw(now);
    this.puffList = this.puffList.filter((p) => now - p.start < p.life).slice(-MAX_PUFFS);
    const pm = this.puffs.instanceMatrix.array as Float32Array;
    const pc = this.puffs.instanceColor!.array as Float32Array;
    let n = 0;
    for (const p of this.puffList) {
      const t = (now - p.start) / p.life;
      if (t < 0) continue;
      const out = 1 - (1 - t) * (1 - t);
      const s = p.size * (0.3 + 0.7 * out) * (t > 0.7 ? (1 - t) / 0.3 : 1);
      this.pos.set(lerp(p.ax, p.bx, out), lerp(p.ay, p.by, out), lerp(p.az, p.bz, out));
      this.tmp.compose(this.pos, this.billboard, this.scl.set(s, s, s)).toArray(pm, n * 16);
      writeColour(pc, n++, p.colour ?? GAS_LIGHT);
    }
    for (const [m, count] of [
      [this.gas, k],
      [this.puffs, n],
    ] as const) {
      m.count = count;
      m.visible = count > 0;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  }

  private drawBursts(mesh: THREE.InstancedMesh, list: Burst[], now: number, life: number, size: (p: number) => number): void {
    let k = 0;
    for (const f of list) {
      if (k >= mesh.instanceMatrix.count) break;
      const s = Math.max(0.01, size((now - f.start) / life) * (f.size ?? 1));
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

  /** The tank test's flat ground, with its rocks. */
  private addTestGround(): void {
    const tiles = CONFIG.map.tiles;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(tiles, tiles, 1, 1), lambert(0x4a5a3c));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(tiles / 2, 0, tiles / 2);
    ground.receiveShadow = true;
    const grid = new THREE.GridHelper(tiles, tiles / 8, 0x5e6e4e, 0x55644a);
    grid.position.set(tiles / 2, 0.02, tiles / 2);
    this.mapGroup.add(ground, grid);
    this.addSpawnPads();
    this.addRocks();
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
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const ALONG = new THREE.Vector3(1, 0, 0);
/** The sun follows the view over a large map in steps of this many tiles. */
const SUN_STEP = 8;

/** Whether a building does something for what is near it: mends vehicles or clears gas. */
function helpsNear(t: BuildingType): boolean {
  return t.role === 'repair' || t.scrubTiles > 0 || t.heals > 0;
}

/** A soft, uneven white puff, thinner toward its edge. */
function puffTexture(): THREE.DataTexture {
  const N = 64;
  const px = new Uint8Array(N * N * 4).fill(255);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N - 0.5;
      const dy = (y + 0.5) / N - 0.5;
      const lumps = 0.5 + 0.09 * Math.sin(dx * 17 + 1) * Math.sin(dy * 15) + 0.06 * Math.sin(dx * 29 - dy * 23);
      const edge = Math.max(0, 1 - Math.hypot(dx, dy) / lumps);
      const rim = Math.max(0, Math.min(1, (0.5 - Math.hypot(dx, dy)) * 8));
      px[(y * N + x) * 4 + 3] = Math.round(255 * Math.min(1, edge * 1.6) * rim);
    }
  }
  const t = new THREE.DataTexture(px, N, N);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** A flat ring from `inner` to `outer` made of small pieces, so it can be laid over uneven ground. `share` holds each corner's angle and share of the radius. */
function roundSheet(inner: number, outer: number, rings: number): THREE.BufferGeometry {
  const AROUND = 96;
  const share: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rings; r++) for (let a = 0; a <= AROUND; a++) share.push((a / AROUND) * 2 * Math.PI, inner + ((outer - inner) * r) / rings);
  for (let r = 0; r < rings; r++) {
    for (let a = 0; a < AROUND; a++) {
      const o = r * (AROUND + 1) + a;
      index.push(o, o + 1, o + AROUND + 1, o + 1, o + AROUND + 2, o + AROUND + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((share.length / 2) * 3), 3));
  g.setAttribute('share', new THREE.BufferAttribute(new Float32Array(share), 2));
  g.setIndex(index);
  return g;
}

/** One geometry from several boxes, so a shape with parts is still one draw call. */
function mergeBoxes(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts)!;
}

function lambert(colour: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: colour });
}

function writeColour(arr: Float32Array, k: number, c: THREE.Color): void {
  arr[k * 3] = c.r;
  arr[k * 3 + 1] = c.g;
  arr[k * 3 + 2] = c.b;
}

/** Replaces an instanced mesh's buffers with ones at least twice as large when `count` instances don't fit. What it showed is lost. */
export function makeRoom(mesh: THREE.InstancedMesh, count: number): void {
  const now = mesh.instanceMatrix.count;
  if (count <= now) return;
  const size = Math.max(count, now * 2);
  mesh.dispose(); // frees the old buffers; the mesh itself goes on
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(size * 16), 16).setUsage(THREE.DynamicDrawUsage);
  if (mesh.instanceColor) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage);
}

/** Lays a unit box (0..1 along x) from a to b, `thick` tiles across. */
function writeBeam(arr: Float32Array, k: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number): void {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const flat = Math.hypot(dx, dz) || 1e-3;
  const len = Math.hypot(flat, dy);
  const up = [(-dx * dy) / (flat * len), flat / len, (-dz * dy) / (flat * len)];
  arr.set([dx, dy, dz, 0, up[0]! * thick, up[1]! * thick, up[2]! * thick, 0, (-dz / flat) * thick, 0, (dx / flat) * thick, 0, ax, ay, az, 1], k * 16);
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
 * (cos, sin) on the map becomes local +x pointing along (cos, 0, sin). On a
 * slope (height gained per tile along x and z) the shape is slanted to lie on it.
 */
/** writeYaw with a uniform scale (bigger soldiers in exosuits). */
function writeYawScaled(arr: Float32Array, k: number, c: number, s: number, x: number, y: number, z: number, scale: number): void {
  writeYaw(arr, k, c * scale, s * scale, x, y, z);
  const o = k * 16;
  arr[o + 5] = scale;
}

function writeYaw(arr: Float32Array, k: number, c: number, s: number, x: number, y: number, z: number, slopeX = 0, slopeZ = 0): void {
  const o = k * 16;
  arr[o] = c;
  arr[o + 1] = slopeX * c + slopeZ * s;
  arr[o + 2] = s;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = 1;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = -s;
  arr[o + 9] = slopeZ * c - slopeX * s;
  arr[o + 10] = c;
  arr[o + 11] = 0;
  arr[o + 12] = x;
  arr[o + 13] = y;
  arr[o + 14] = z;
  arr[o + 15] = 1;
}
