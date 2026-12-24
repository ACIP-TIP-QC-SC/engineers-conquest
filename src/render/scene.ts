import { type Around, type Hear, engineOf, hitSound, shotSound } from '../audio/battle';
import { EV_STRIKE, STRIKE_HIT } from '../sim/strikes';
import { CRATES, CRATE_SHOWN, EV_CRATE, EV_CRATE_OPENED } from '../sim/crates';
import { BRIDGE_HP, bridgesOf } from '../sim/bridges';
import { chuteModel, crateModel } from './models/crate';
import { StrikeMarks } from './strike-marks';
import { Portraits, type Sitter } from './portraits';
import * as THREE from 'three';
import { CONFIG } from '../sim/config';
import { FOG_CLEAR, FOG_SEEN } from '../sim/fog';
import { BRIDGE, CITY, WATER } from '../sim/terrain';
import { BUILDINGS, DMG_BALLISTIC, DMG_CHEMICAL, DMG_ELECTRIC, DMG_EXPLOSIVE, DMG_FLAK, ECONOMY, FACTIONS, COMBAT, MAPS, UNITS, WEAPONS, fullHp, unitCapOf, type BuildingRole, type BuildingType, type MapDef, type UnitLook } from '../sim/catalog';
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
  FLAG_OWNER_MASK,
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
  STATE_PERK,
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
import { Heights, PLATEAU_HEIGHT, buildLandscape, placeOf, type Landscape } from './landscape';
import { Kit, ModelMesh, OUT, RUNNING, gearOf, stacked, kitMaterial, kitTime, type Gear } from './kit';
import { setPlain } from './ground';
import { streakShape, streaks } from './streaks';
import { Blasts } from './blasts';
import { Effects, MARK_TREADS, MARK_TYRES } from './effects';
import { BUILDING_MODELS, scaffold } from './models/buildings';
import { HEAPS } from './models/nature';
import { UNIT_MODELS, slungPillbox, wreckModel } from './models/units';

/**
 * 3D view of the battle. All units of a kind are drawn in one or two calls: a hull and,
 * for those with a gun that turns, a top (models/units.ts). Fire, smoke, dust and marks on the
 * ground are in effects.ts, and what they are put together from in blasts.ts.
 *
 * The rules use whole numbers; drawing converts them to decimals and smooths
 * motion between rules updates. Nothing here feeds back into the rules.
 */

const SUB = 1024; // sub-tiles per tile
/** Most tanks the stress test can show (matches the ?units= limit). */
export const MAX_UNITS = 2000;
/** Most units a match can show. */
const MAX_IN_MATCH = Math.max(...MAPS.map((m) => unitCapOf(m)));
const ANGLE_TO_RAD = (2 * Math.PI) / 4096;
const TEAM_COLOURS = [new THREE.Color(0xe0a43a), new THREE.Color(0x4f8fd8)];
const FACTION_COLOURS = FACTIONS.map((f) => new THREE.Color(f.colour));
const FACTION_TRIMS = FACTIONS.map((f) => new THREE.Color(f.trim));
/** What tech buildings are made of, and their trim while nobody holds them. */
const TECH_COLOUR = new THREE.Color(0xb9b4a6);
const NOBODYS = new THREE.Color(0x8d9196);
/** Behind the health in a bar, and how far a player's colour shows round it (tiles). */
const BAR_BACK = new THREE.Color(0x101010);
const BAR_EDGE = 0.24;
const FIRST_BUILDINGS = 256;
const PILES_PER_FIELD = 18;
const MAX_FIELDS = Math.max(...MAPS.map((m) => m.fields.length));
/** About how high each kind of building stands (tiles), leaving out masts: for outlines and health bars. */
const BUILDING_HEIGHT: Record<BuildingRole, number> = {
  hq: 2.6,
  power: 1.5,
  refinery: 2.1,
  quarry: 1.0,
  barracks: 1.4,
  factory: 1.8,
  radar: 3.0,
  defense: 1.3,
  lab: 1.9,
  repair: 1.4,
  bank: 1.3,
  pad: 0.6,
  fence: 1.5,
  wall: 1.05,
  capstone: 3.2,
  tech: 2.2,
};
/** The roof of a Pillbox, where the soldiers inside show. */
const PILLBOX_ROOF = 0.82;
/** How high one storey of scaffolding is, and how far it stands above the walls going up (tiles). */
const STOREY = 1;
const SCAFFOLD_ABOVE = 0.35;
/** The share of the way a defense's gun turns to where the rules have it each drawn frame. */
const GUN_GLIDE = 0.3;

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
/** The circle close round a defense that it can't fire into. */
const RANGE_CLOSE = 0xff4a3a;
const GHOST_MAX = 32;
const GHOST_OK = new THREE.Color(0x6fe07a);
const GHOST_BAD = new THREE.Color(0xff5a4a);

/** How high aircraft fly above the ground (tiles). */
const AIR_HEIGHT = 2.6;
/** How near an aircraft's drawn spot a shot must end to go up to it (tiles). */
const AIR_HIT = 1.4;
const HULL_TOP = 0.65;
const TURRET_Y = HULL_TOP + 0.17;
const RECOIL_MS = 220;
const RECOIL_DIST = 0.28;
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
/** A soldier's bar is shorter when it always shows, so that those of a crowd don't run together. */
const BAR_W_SOLDIER = 0.7;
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
const WHITE = new THREE.Color(0xffffff);
/** How high above its spot a crate starts (tiles). */
const CRATE_DROP = 16;
const BOARDS = new THREE.Color(0xb98a4e);
const SPLASH = new THREE.Color(0xc4dde4);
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
/** Puffs of a spray: how long they fly, and how many a shot. */
const SPRAY_MS = 420;
const SPRAY_PUFFS = 5;
/** Damage of a shot that counts as 1 for the size of its flash and blast. */
const BIG_SHOT = 110;
/** From this damage on a shell trails smoke. */
const SMOKY_SHOT = 80;
/** With more shots than this in one update, only some of them get a flash and sparks. */
const BUSY = 14;
/** How often a chimney, a fire, a smoking vehicle and a driving one give off a puff (ms). */
const CHIMNEY_MS = 330;
const FIRE_MS = 95;
const FLAMES_MS = 700;
const SMOKE_MS = 170;
const DUST_MS = 150;
const TRAIL_MS = 45;
/** Below these shares of its health a building or vehicle smokes, and burns. */
const SMOKES_BELOW = 0.6;
const BURNS_BELOW = 0.33;
/** How far a vehicle drives before it leaves its next mark on the ground (tiles), and how long that stays. */
const MARK_EVERY = 1.1;
const MARK_MS = 14_000;
const SHELL_COLOURS = {
  tracer: new THREE.Color(0xfff0a0),
  shell: new THREE.Color(0xffa850),
  electric: new THREE.Color(0x9fe6ff),
  acid: new THREE.Color(0xc0f040),
} as const;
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
  colour: THREE.Color;
  long: number;
  thick: number;
  /** How high it flies in the middle. */
  lob: number;
  smoky: boolean;
}

type AirLook = 'gyro' | 'drone' | 'duster' | 'crane';
const WALKER_LOOKS: ReadonlySet<string> = new Set(['mech', 'artilleryMech', 'colossus']);
const AIR_LOOKS: ReadonlySet<string> = new Set<AirLook>(['gyro', 'drone', 'duster', 'crane']);
/** Soldiers are drawn a little larger than life, to be made out from above; wide ones more so. */
function soldierSize(radius: number): number {
  return radius > 450 ? APEX_SIZE : radius > 320 ? 1.75 : radius > 260 ? 1.5 : 1.38;
}
/** From these distances (tiles) on, models are drawn in their middle and their simple version. */
const MIDDLE_FROM = 52;
const SIMPLE_FROM = 88;
/** With more units than this in view they are drawn one level simpler, and with more than CROWD_SIMPLE in the simplest, so that big battles stay smooth. */
const CROWD_MIDDLE = 60;
const CROWD_SIMPLE = 170;
/** The version of a unit that throws its shadow, and that shows in a crowd from far away; and the one that throws a building's shadow. */
const BAREST = 3;
const BUILDING_SHADOW = 1;
/** Shade under things: how far above the ground it lies, and how much wider than the thing it reaches. */
const SHADE_UP = 0.03;
const SHADE_WIDE = 1.42;
/** Walls and roofs are cut into pieces of about this size (tiles) for baked shade. */
const BUILDING_CELL = 0.5;
/** How far outside the view a unit is still drawn, for its shadow (tiles). */
const VIEW_MARGIN = 3;
/** How far above the usual height the health bar of a tall unit shows, and where a Colossus Walker's guns are. */
const TALL: Partial<Record<UnitLook, number>> = { colossus: 1.7, borer: 0.4, railgun: 0.3 };
const COLOSSUS_GUNS = 1.75;
/** An Apex Mutant's size next to a soldier's, and how high it leaps (tiles). */
const APEX_SIZE = 2.4;
const LEAP_HEIGHT = 2.6;
/** How often the ground stirs over a Tunnel Boring Machine. */
const EARTH_MS = 450;
/** A railgun's beam. */
const BEAM_MS = 320;

/** The meshes of a unit type, and what it leaves on the ground when it drives. */
interface UnitMeshes {
  base: ModelMesh;
  top: ModelMesh | null;
  /** Its footprint, for the shade under it. */
  long: number;
  wide: number;
  gear: Gear | null;
}

/** The meshes of a building type: what stands still, a defense's gun, and what joins a wall to the next. */
interface BuildingMeshes {
  base: ModelMesh;
  top: ModelMesh | null;
  arm: ModelMesh | null;
  /** How high the top of `base` is. */
  tall: number;
}

/** A building as it is to be drawn. */
interface Standing {
  id: number;
  type: number;
  cx: number;
  cz: number;
  base: number;
  body: THREE.Color;
  trim: THREE.Color;
  /** Walls: bit k is set where one stands beside it, at WALL_SIDES[k]. */
  joins: number;
  /** How much of it is up (0..1), or -1 when it is finished. */
  risen: number;
  /** Switched off by a pulse. */
  out: boolean;
  /** The share of its health it has. */
  health: number;
  /** Being built on now. */
  working: boolean;
  /** Where its gun points (radians). */
  aim: number;
}
const WALL_SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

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
  private readonly aim = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private readonly sun: THREE.DirectionalLight;
  private readonly sunUp = new THREE.Vector3();
  /** The models of each unit type on the map so far, by type. */
  private readonly models = new Map<number, UnitMeshes>();
  private readonly material = kitMaterial();
  /** Distance each unit has driven (tiles), and how much it is on the move (0..1). */
  private readonly driven = new Float32Array(MAX_UNITS);
  private readonly moving = new Float32Array(MAX_UNITS);
  private simpleModels = false;
  /** How many units were drawn in the last frame. */
  private inView = 0;
  /** What a Sky Crane carries is drawn as its faction's harvester. */
  private readonly cargo = UNITS.findIndex((u) => u.id === 'dumpHauler');
  private readonly frustum = new THREE.Frustum();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), VIEW_MARGIN);
  private readonly bigBall = new THREE.Sphere();
  private readonly shells: THREE.InstancedMesh;
  private readonly casters: THREE.Object3D[] = [];
  private readonly lastFire = new Float64Array(MAX_UNITS).fill(-1e9);
  private shellList: Shell[] = [];
  private boltList: Bolt[] = [];
  /** The last spark thrown by each switched-off unit (its number in time). */
  private readonly sparks = new Int32Array(MAX_UNITS);
  /** Lightning, and the wires of live fences. */
  private readonly bolts: THREE.InstancedMesh;
  private readonly wires: THREE.InstancedMesh;
  /** Gas lying on the ground. */
  private readonly gas: THREE.InstancedMesh;
  private readonly effects: Effects;
  private readonly blasts: Blasts;
  /** When the last picture was drawn. */
  private lastNow = 0;
  /** How far each unit had driven at its last mark on the ground. */
  private readonly marked = new Float32Array(MAX_UNITS);
  private readonly wrecks: ModelMesh;
  private readonly crates: ModelMesh;
  private readonly chutes: ModelMesh;
  /** Crates the player knows of: where (tiles), and when each lands (screen time; 0 for one that has). */
  private crateList: { x: number; z: number; lands: number }[] = [];
  /** Those seen in the air, by their spot. */
  private readonly falling = new Set<number>();
  /** Crosses over units that a crate made better for good. */
  private readonly perks: THREE.InstancedMesh;
  /** The map as it is now: without the bridges that fell. */
  private map: MapDef | null = null;
  /** Health left of each bridge, where they can be destroyed. */
  private bridges: Int32Array | null = null;
  private readonly slung: ModelMesh;
  /** Aircraft by look, their tail fins in the owner's colour, rotors, and a dark spot on the ground below each where shadows are off. */
  private readonly airShadows: THREE.InstancedMesh;
  /** Soft shade on the ground close under units and buildings, where little light gets in. */
  private readonly unitShade: THREE.InstancedMesh;
  private readonly siteShade: THREE.InstancedMesh;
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
  private readonly pips: THREE.InstancedMesh;
  /** Blue rings under the carriers selected soldiers are heading into. */
  private readonly enterRings: THREE.InstancedMesh;
  private enteredUnits: readonly number[] = [];
  private readonly strikes: StrikeMarks;
  private width = 1;
  private height = 1;
  private pixelScale = 2;
  private shadows = true;
  private readonly tmp = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private mapGroup = new THREE.Group();
  private land: Landscape | null = null;
  private readonly sky = new THREE.HemisphereLight(0xdfe8d8, 0x4a4438, 1.2);
  /** The models of each building type on the map so far, by type, and scaffolding by size. */
  private readonly buildingModels = new Map<number, BuildingMeshes>();
  private readonly scaffolds = new Map<string, ModelMesh>();
  /** The buildings in the last snapshot, ready to be drawn. */
  private readonly portraits: Portraits;
  private standing: Standing[] = [];
  /** Where each defense's gun points (radians) and when it last fired, by building number. */
  private readonly gunAngles = new Map<number, number>();
  private readonly gunFired = new Map<number, number>();
  private readonly bBarBacks: THREE.InstancedMesh;
  private readonly bBarFills: THREE.InstancedMesh;
  /** How long one update of the rules lasts, in ms: the match's game speed changes it. */
  updateMs = TICK_MS;
  /** The factions playing (player first), for unit colours; null outside a match. */
  private factions: readonly number[] | null = null;
  /** Each player's colour, on trim and round health bars; empty when they wear their factions'. */
  private playerColours: THREE.Color[] = [];
  /** Each player's colour, also with two players: tech buildings show who holds them. */
  private holderColours: THREE.Color[] = [];
  /** Which players are the player's enemies: their health bars always show. */
  private foes: readonly boolean[] = [];
  /** The last building snapshot, for blasts where a building fell. */
  private lastBuildings: Int32Array = new Int32Array(0);
  /** A green stub on the roof for each soldier inside. */
  private readonly garrison: THREE.InstancedMesh;
  private readonly heaps: ModelMesh[];
  private readonly ghostMesh: THREE.InstancedMesh;
  /** The see-through models for placing, by type; the one shown now. */
  private readonly ghosts = new Map<number, ModelMesh>();
  private readonly ghostMaterial = kitMaterial();
  private ghostModel: ModelMesh | null = null;
  /** How far a defense being placed will fire: a faint disc with a bright edge, laid on the ground. */
  private readonly rangeMark: THREE.Group;
  private readonly rangeParts: readonly THREE.Mesh[];
  /** How near is too near for it: a red disc in the middle of that circle. */
  private readonly closeMark: THREE.Group;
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
    this.portraits = new Portraits(this.renderer);
    this.scene.background = new THREE.Color(0x1c1f1a);
    const tiles = CONFIG.map.tiles;

    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 600);
    this.rig = new CameraRig(this.camera, { width: tiles, height: tiles });

    this.scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.95);
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.near = 1;
    cam.far = 320;
    this.sun.shadow.bias = -0.0015;
    this.scene.add(this.sun, this.sun.target);

    this.scene.add(this.mapGroup);

    this.wrecks = this.model(wreckModel, MAX_WRECKS);
    this.crates = this.model(crateModel);
    this.chutes = this.model(chuteModel);
    this.slung = this.model(slungPillbox);

    this.shells = this.instanced(streakShape(), streaks(0xffffff, 1), 1024, false, true);
    this.effects = new Effects(this.scene, (x, z) => this.heightAt(x, z));
    this.blasts = new Blasts(this.effects, (x, z) => this.heightAt(x, z));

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

    this.airShadows = this.instanced(new THREE.CircleGeometry(0.75, 16).rotateX(-Math.PI / 2).translate(0, 0.05, 0), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }), MAX_IN_MATCH, false, false);

    const sheet = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const soft = new THREE.MeshBasicMaterial({ color: 0x0a0c10, map: shadeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.unitShade = this.instanced(sheet, soft, MAX_UNITS, false);
    this.siteShade = this.instanced(sheet, soft, FIRST_BUILDINGS, false);

    // Health bars over damaged buildings.
    this.bBarBacks = this.instanced(new THREE.PlaneGeometry(1, 1), overlay(0xffffff, 0.75), FIRST_BUILDINGS, false, true);
    this.bBarFills = this.instanced(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), overlay(0xffffff), FIRST_BUILDINGS, false, true);
    this.bBarBacks.renderOrder = 2;
    this.bBarFills.renderOrder = 3;

    const beam = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0);
    this.bolts = this.instanced(streakShape().translate(0.5, 0, 0), streaks(0x3aa8ff, 0), MAX_BOLTS * BOLT_PARTS, false);
    this.wires = this.instanced(beam, new THREE.MeshBasicMaterial({ color: 0x8fe6ff }), 64, false);

    this.strikes = new StrikeMarks(this.scene, (x, z) => this.heightAt(x, z));
    this.gas = this.instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, opacity: 0.5, depthWrite: false }), 512, false, true);
    this.pips = this.instanced(new THREE.PlaneGeometry(0.2, 0.2), overlay(0x7dff8a), MAX_IN_MATCH, false);
    this.pips.renderOrder = 3;
    this.perks = this.instanced(mergeBoxes([new THREE.PlaneGeometry(0.4, 0.14), new THREE.PlaneGeometry(0.14, 0.4)]), overlay(0x6fc4ff), MAX_IN_MATCH, false);
    this.perks.renderOrder = 3;

    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.garrison = this.instanced(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 8).translate(0, 0.2, 0), lambert(GARRISON_PIP.getHex()), 64, true, false);
    this.heaps = HEAPS.map((make) => this.model(make, MAX_FIELDS * PILES_PER_FIELD));
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
    this.ghostMesh = new THREE.InstancedMesh(box.clone(), ghostMat, GHOST_MAX);
    for (let k = 0; k < GHOST_MAX; k++) this.ghostMesh.setColorAt(k, GHOST_OK);
    this.ghostMesh.frustumCulled = false;
    this.ghostMesh.visible = false;
    this.ghostMesh.renderOrder = 4;
    this.ghostMaterial.transparent = true;
    this.ghostMaterial.opacity = 0.6;
    this.scene.add(this.ghostMesh);
    this.rangeMaterials = [overlay(0xffffff, 0.12), overlay(0xffffff, 0.9)];
    const disc = new THREE.Mesh(roundSheet(0, 1, 24), this.rangeMaterials[0]);
    const edge = new THREE.Mesh(roundSheet(0.982, 1, 1), this.rangeMaterials[1]);
    disc.frustumCulled = false;
    edge.frustumCulled = false;
    disc.renderOrder = 2; // over the fog
    edge.renderOrder = 2;
    this.rangeParts = [disc, edge];
    this.rangeMark = new THREE.Group().add(disc, edge);
    this.rangeMark.visible = false;
    this.scene.add(this.rangeMark);
    const near = [new THREE.Mesh(roundSheet(0, 1, 6), overlay(RANGE_CLOSE, 0.22)), new THREE.Mesh(roundSheet(0.96, 1, 1), overlay(RANGE_CLOSE, 0.9))];
    for (const m of near) {
      m.frustumCulled = false;
      m.renderOrder = 2;
    }
    this.closeMark = new THREE.Group().add(...near);
    this.rangeMark.add(this.closeMark);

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
      const picture = (m.material as THREE.MeshLambertMaterial | undefined)?.map;
      if (picture) {
        picture.dispose();
        (m.material as THREE.Material).dispose();
      }
      const idx = this.casters.indexOf(o);
      if (idx >= 0) this.casters.splice(idx, 1);
    });
    this.fieldDiscs = [];
    this.map = map;
    this.bridges = null;
    this.crateList = [];
    this.falling.clear();
    this.scene.background = new THREE.Color(map ? 0x2a2e33 : 0x1c1f1a);
    this.mapWidth = map ? map.width : CONFIG.map.tiles;
    this.mapHeight = map ? map.height : CONFIG.map.tiles;
    if (map) {
      this.heights = new Heights(map.ground);
      this.land = buildLandscape(map, this.heights, this.casters);
      this.mapGroup = this.land.group;
      setPlain(this.land.ground, this.simpleModels);
      const { sun, sky, dirt } = placeOf(map);
      this.blasts.dustColour.set(dirt[1]);
      this.sun.color.set(sun);
      this.sky.color.set(sky);
      for (const f of map.fields) this.fieldDiscs.push({ x: f.x + 0.5, z: f.y + 0.5, r: f.radius });
    } else {
      this.heights = null;
      this.land = null;
      this.mapGroup = new THREE.Group();
      this.addTestGround();
    }
    this.scene.add(this.mapGroup);
    this.rig.setBounds(this.mapWidth, this.mapHeight);
    this.sizeFog(map ? this.heights : null);
    this.garrison.count = 0;
    this.standing = [];
    this.gunAngles.clear();
    this.gunFired.clear();
    for (const h of this.heaps) {
      h.begin();
      h.end();
    }
    this.bBarBacks.count = 0;
    this.bBarFills.count = 0;
    this.lastBuildings = new Int32Array(0);
    this.effects.clear();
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

  /**
   * Points the sun at the ground in view and fits its shadows to it, so that they are as sharp as
   * the view is close. It moves in whole dots of the shadow picture, so that shadows don't flicker.
   */
  private aimSun(): void {
    const { focusX, focusZ, distance } = this.rig;
    const cam = this.sun.shadow.camera;
    // Sizes go in steps, for the same reason.
    const half = Math.min(110, 1.12 ** Math.ceil(Math.log(distance * 0.95 + 4) / Math.log(1.12)));
    if (cam.right !== half) {
      [cam.left, cam.right, cam.top, cam.bottom] = [-half, half, half, -half];
      cam.updateProjectionMatrix();
    }
    const dot = (half * 2) / this.sun.shadow.mapSize.x;
    const at = this.pos.set(focusX, 0, focusZ - distance * 0.12);
    const right = this.scl.crossVectors(UP, SUN_FROM).normalize();
    at.addScaledVector(right, Math.round(at.dot(right) / dot) * dot - at.dot(right));
    const up = this.sunUp.crossVectors(SUN_FROM, right).normalize();
    at.addScaledVector(up, Math.round(at.dot(up) / dot) * dot - at.dot(up));
    this.sun.target.position.copy(at);
    this.sun.position.copy(at).addScaledVector(SUN_FROM, 1);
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
   * `colours` tells whose is whose; without them everybody wears their faction's trim. `foes`: which players are enemies.
   */
  setFactions(f: readonly number[] | null, colours: readonly string[] = [], foes: readonly boolean[] = []): void {
    this.factions = f;
    this.foes = foes;
    this.playerColours = f ? colours.map((c) => new THREE.Color(c)) : [];
    this.holderColours = colours.map((c) => new THREE.Color(c));
    // Built now, so that the match doesn't stutter when the first of a kind goes up.
    BUILDINGS.forEach((t, type) => {
      if (!f || (t.role !== 'tech' && !f.includes(t.faction))) return;
      this.buildingModel(type);
      if (t.role !== 'wall' && t.role !== 'tech') this.scaffoldOf(t);
    });
  }

  /** A unit's body colour: its faction's in a match (darker for the other side when both play the same faction), else its team's. */
  private unitColour(faction: number, team: number, out: THREE.Color): THREE.Color {
    if (!this.factions || faction < 0) return out.copy(TEAM_COLOURS[team ? 1 : 0]!);
    out.copy(FACTION_COLOURS[faction]!);
    if (this.factions.length === 2 && team === 1 && this.factions[0] === this.factions[1]) out.multiplyScalar(0.55);
    return out;
  }

  /** Takes in the buildings of a snapshot (BUILDING_STRIDE values each); drawBuildings draws them. */
  updateBuildings(buf: Int32Array): void {
    const n = buf.length / BUILDING_STRIDE;
    const live = (id: number): boolean => {
      const state = buf[id * BUILDING_STRIDE + BS_STATE]!;
      return state === B_DONE || state === B_RISING;
    };
    let count = 0;
    let soldiers = 0;
    // Walls join up with those beside them.
    const walls = new Set<number>();
    for (let id = 0; id < n; id++) {
      if (!live(id)) continue;
      const o = id * BUILDING_STRIDE;
      count++;
      soldiers += buf[o + BS_INSIDE]!;
      if (BUILDINGS[buf[o + BS_TYPE]!]!.role === 'wall') walls.add(buf[o + BS_TY]! * this.mapWidth + buf[o + BS_TX]!);
    }
    const hurt = this.bridges && this.map ? bridgesOf(this.map).flatMap(([x, y, w, h], k) => (this.bridges![k]! > 0 && this.bridges![k]! < BRIDGE_HP ? [{ x: x + w / 2, z: y + h / 2, f: this.bridges![k]! / BRIDGE_HP }] : [])) : [];
    makeRoom(this.bBarFills, count + hurt.length);
    makeRoom(this.bBarBacks, count * 2 + hurt.length); // an edge in the player's colour, then the bar
    makeRoom(this.garrison, soldiers);
    makeRoom(this.wires, n * 4);
    const wire = this.wires.instanceMatrix.array as Float32Array;
    const pip = this.garrison.instanceMatrix.array as Float32Array;
    const hb = this.bBarBacks.instanceMatrix.array as Float32Array;
    const hbc = this.bBarBacks.instanceColor!.array as Float32Array;
    const hf = this.bBarFills.instanceMatrix.array as Float32Array;
    const hfc = this.bBarFills.instanceColor!.array as Float32Array;
    let nw = 0;
    let ns = 0;
    let nh = 0;
    let ne = 0;
    let aims = 0;
    /** A health bar `bw` wide, filled to `f`, with an edge in its owner's colour. */
    const bar = (cx: number, by: number, cz: number, bw: number, f: number, edge?: THREE.Color): void => {
      this.pos.set(cx, by, cz);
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
      writeColour(hfc, nh++, this.col);
    };
    for (const m of this.targetOutlines) m.visible = false;
    this.bays.length = 0;
    this.standing.length = 0;
    this.lastBuildings = buf;
    for (let id = 0; id < n; id++) {
      if (!live(id)) continue;
      const o = id * BUILDING_STRIDE;
      const type = buf[o + BS_TYPE]!;
      const t = BUILDINGS[type]!;
      const tx = buf[o + BS_TX]!;
      const ty = buf[o + BS_TY]!;
      const cx = tx + t.w / 2;
      const cz = ty + t.h / 2;
      const base = this.heightAt(cx, cz);
      const owner = buf[o + BS_OWNER]!;
      const rising = buf[o + BS_STATE] === B_RISING;
      const work = buf[o + BS_WORKING]!;
      if (t.mends && !rising && owner === 0) this.bays.push([cx, cz]);
      const p = rising ? Math.max(0.08, buf[o + BS_PROGRESS]! / 1000) : 1;
      const height = buildingHeight(t) * p;

      const tech = t.role === 'tech';
      const body = (tech ? TECH_COLOUR : FACTION_COLOURS[t.faction]!).clone().multiplyScalar(0.9);
      const trim = ((tech ? this.holderColours : this.playerColours)[owner] ?? (tech ? NOBODYS : FACTION_TRIMS[t.faction]!)).clone();
      const tint = (colour: THREE.Color, much: number): void => {
        body.lerp(colour, much);
        trim.lerp(colour, much);
      };
      // Going up: pale while it waits because Scrap ran out.
      if (rising && !(work & 4)) tint(SCAFFOLD, 0.6);
      if (work & 16) tint(CORRODED, 0.55);
      if (work & 32) tint(SWITCHED_OFF, 0.7);
      // A building your selected units were told to attack glows red; one they are going into, blue.
      const aimed = this.aimedBuildings.has(id) ? TARGET_RED : this.enteredBuildings.has(id) ? ENTER_BLUE : null;
      if (aimed) {
        tint(aimed, 0.65);
        const mark = this.targetOutlines[aims++];
        if (mark) {
          mark.visible = true;
          mark.material = aimed === TARGET_RED ? this.redLine : this.blueLine;
          mark.scale.set(t.w + 0.2, height + 0.1, t.h + 0.2);
          mark.position.set(cx, base, cz);
        }
      }
      let joins = 0;
      if (t.role === 'wall') {
        WALL_SIDES.forEach(([dx, dz], k) => {
          const x = tx + dx;
          if (x >= 0 && x < this.mapWidth && walls.has((ty + dz) * this.mapWidth + x)) joins |= 1 << k;
        });
      }
      this.standing.push({ id, type, cx, cz, base, body, trim, joins, risen: rising ? p : -1, out: (work & 32) > 0 || owner < 0, health: buf[o + BS_HP]! / t.hp, working: (work & 4) > 0, aim: buf[o + BS_AIM]! * ANGLE_TO_RAD });

      // A live fence: two wires to the next pylon east, and south.
      const link = buf[o + BS_LINK]!;
      if (!rising && link) {
        for (const [ex, ez] of [[link & 7, 0], [0, link >> 3]] as const) {
          if (!ex && !ez) continue;
          const far = this.heightAt(cx + ex, cz + ez);
          for (const up of [0.5, 1.1]) writeBeam(wire, nw++, cx, base + up, cz, cx + ex, far + up, cz + ez, 0.09);
        }
      }
      // Soldiers inside stand round the edge of the roof: near side first, then far side, left and right.
      // The Engineer in a tech building doesn't show: its colours tell.
      const inside = tech ? 0 : buf[o + BS_INSIDE]!;
      for (let k = 0; k < inside; k++) {
        const along = ((k % 4) - 1.5) * 0.4;
        const side = k >> 2;
        const px = side === 0 || side === 1 ? along : k % 2 ? 0.58 : -0.58;
        const pz = side === 0 ? 0.58 : side === 1 ? -0.58 : k % 4 < 2 ? -0.2 : 0.2;
        this.tmp.makeTranslation(cx + px, base + PILLBOX_ROOF, cz + pz).toArray(pip, ns++ * 16);
      }
      const hp = buf[o + BS_HP]!;
      if (hp >= t.hp && !(this.foes[owner] && t.role !== 'wall' && t.role !== 'fence')) continue;
      // A bar over a damaged building and over every enemy one (whole walls aside), facing the camera.
      const f = Math.max(0, Math.min(1, hp / t.hp));
      const bw = Math.min(3, t.w * 0.8);
      bar(cx, base + height + 0.9, cz, bw, f, this.playerColours[owner]);
    }
    for (const { x, z, f } of hurt) bar(x, 1.9, z, 3, f);
    show(this.wires, nw);
    show(this.garrison, ns);
    show(this.bBarBacks, ne);
    show(this.bBarFills, nh);
  }

  /** Draws the buildings in view, with their guns turning and their walls going up. */
  private drawBuildings(now: number): void {
    const level = this.level;
    const all = [...this.buildingModels.values()].flatMap((m) => [m.base, m.top, m.arm]).concat([...this.scaffolds.values()]);
    for (const m of all) m?.begin(level);
    const shade = this.siteShade.instanceMatrix.array as Float32Array;
    let ns = 0;
    for (const b of this.standing) {
      const t = BUILDINGS[b.type]!;
      this.bigBall.center.set(b.cx, b.base + 1, b.cz);
      this.bigBall.radius = Math.hypot(t.w, t.h) / 2 + VIEW_MARGIN;
      if (!this.frustum.intersectsSphere(this.bigBall)) continue;
      const model = this.buildingModel(b.type);
      // Below 0: how high it stands so far.
      const running = b.risen >= 0 ? -b.risen * model.tall : b.out ? OUT : RUNNING;
      writeYaw(...model.base.next(b.body, b.trim, 0, running), 1, 0, b.cx, b.base, b.cz);
      if (t.role !== 'wall' && t.role !== 'fence' && ns < FIRST_BUILDINGS) writeSheet(shade, ns++, 1, 0, b.cx, b.base + SHADE_UP, b.cz, t.w * SHADE_WIDE, t.h * SHADE_WIDE);
      if (model.arm) {
        WALL_SIDES.forEach(([dx, dz], k) => {
          if (b.joins & (1 << k)) writeYaw(...model.arm!.next(b.body, b.trim, 0, running), dx, dz, b.cx, b.base, b.cz);
        });
      }
      if (b.risen >= 0 && t.role !== 'wall') {
        // Scaffolding, a storey at a time.
        const tall = b.risen * model.tall + SCAFFOLD_ABOVE;
        const poles = this.scaffoldOf(t);
        for (let y = 0; y < tall; y += STOREY) {
          const [arr, k] = poles.next(WHITE, WHITE, 0, RUNNING);
          this.tmp.makeScale(1, Math.min(STOREY, tall - y), 1).setPosition(b.cx, b.base + y, b.cz).toArray(arr, k * 16);
        }
        if (b.working && this.due(now, 520, b.id)) this.blasts.crackle(b.cx + ((b.id * 7 + Math.floor(now / 520)) % 5) * 0.2 * t.w - t.w * 0.4, b.base + b.risen * model.tall, b.cz + t.h * 0.3, now);
        continue;
      }
      if (b.risen < 0) this.smoulder(b, t, now);
      if (!model.top) continue;
      const old = this.gunAngles.get(b.id) ?? b.aim;
      const angle = old + Math.atan2(Math.sin(b.aim - old), Math.cos(b.aim - old)) * GUN_GLIDE;
      this.gunAngles.set(b.id, angle);
      const age = now - (this.gunFired.get(b.id) ?? -1e9);
      const kick = age >= 0 && age < RECOIL_MS ? RECOIL_DIST * (1 - age / RECOIL_MS) : 0;
      writeYaw(...model.top.next(b.body, b.trim, 0, running, kick), Math.cos(angle), Math.sin(angle), b.cx, b.base, b.cz);
    }
    for (const m of all) m?.end();
    show(this.siteShade, ns);
  }

  /** Smoke from the chimneys of a building at work, and from its walls when it is damaged; fire when it is badly so. */
  private smoulder(b: Standing, t: BuildingType, now: number): void {
    if (!b.out && !this.simpleModels) {
      BUILDING_MODELS[t.id]!.smoke?.forEach(([x, y, z, size, dark], k) => {
        if (this.due(now, CHIMNEY_MS, b.id * 5 + k)) this.blasts.smoke(b.cx + x, b.base + y, b.cz + z, size, dark, now);
      });
    }
    if (b.health >= SMOKES_BELOW || t.role === 'wall' || t.role === 'fence') return;
    const tall = Math.min(1.6, buildingHeight(t) * 0.6);
    const fires = b.health < BURNS_BELOW ? Math.min(3, t.w) : 1;
    for (let k = 0; k < fires; k++) {
      // Always the same spots of the same building.
      const own = b.id * 3 + k;
      const x = b.cx + (((own * 0.618) % 1) - 0.5) * t.w * 0.7;
      const z = b.cz + (((own * 0.414) % 1) - 0.3) * t.h * 0.7;
      if (this.due(now, SMOKE_MS, own)) this.blasts.smoke(x, b.base + tall + 0.3, z, 0.9, b.health < BURNS_BELOW ? 1 : 0.5, now);
      if (b.health < BURNS_BELOW && this.due(now, FIRE_MS, own)) {
        this.blasts.burn(x, b.base + tall, z, 0.8, now);
        if (this.due(now, FLAMES_MS, own)) this.blasts.flames(x, b.base + tall - 0.1, z, 1.7, now, FLAMES_MS * 2.4);
      }
    }
  }

  /** The models of a building type, built the first time they are asked for. */
  private buildingModel(type: number): BuildingMeshes {
    let m = this.buildingModels.get(type);
    if (!m) {
      const make = BUILDING_MODELS[BUILDINGS[type]!.id]!;
      const base = this.model(make.base, undefined, undefined, BUILDING_CELL, BUILDING_SHADOW);
      base.mesh.geometry.computeBoundingBox();
      m = { base, top: make.top ? this.model(make.top, undefined, undefined, 0, BUILDING_SHADOW) : null, arm: make.arm ? this.model(make.arm, 64, undefined, 0, BUILDING_SHADOW) : null, tall: base.mesh.geometry.boundingBox!.max.y };
      for (const part of [m.base, m.top, m.arm]) part?.begin(this.level);
      this.buildingModels.set(type, m);
    }
    return m;
  }

  /** The scaffolding round a building of this size. */
  private scaffoldOf(t: BuildingType): ModelMesh {
    const key = `${t.w}x${t.h}`;
    let m = this.scaffolds.get(key);
    if (!m) {
      m = this.model((k) => scaffold(k, t.w, t.h));
      m.begin(this.level);
      this.scaffolds.set(key, m);
    }
    return m;
  }

  /** Scrap piles on each salvage field, fewer as it runs low (FIELD_STRIDE values each). */
  updateFields(buf: Int32Array): void {
    this.lastFields = buf;
  }
  private lastFields: Int32Array = new Int32Array(0);

  /** The piles of Scrap on the fields in view. */
  private drawFields(): void {
    const buf = this.lastFields;
    for (const h of this.heaps) h.begin(Math.max(this.level, this.shownLevel > 1 ? 1 : 0));
    const n = Math.min(this.fieldDiscs.length, buf.length / FIELD_STRIDE);
    for (let f = 0; f < n; f++) {
      this.bigBall.center.set(this.fieldDiscs[f]!.x, this.heightAt(this.fieldDiscs[f]!.x, this.fieldDiscs[f]!.z), this.fieldDiscs[f]!.z);
      this.bigBall.radius = this.fieldDiscs[f]!.r + VIEW_MARGIN;
      if (!this.frustum.intersectsSphere(this.bigBall)) continue;
      const amount = buf[f * FIELD_STRIDE + 3]!;
      const max = buf[f * FIELD_STRIDE + 4]! || 1;
      const show = Math.ceil((PILES_PER_FIELD * amount) / max);
      const d = this.fieldDiscs[f]!;
      const base = this.heightAt(d.x, d.z);
      for (let p = 0; p < show; p++) {
        // Fixed scatter: golden-angle spiral inside the field.
        const a = p * 2.39996;
        const r = d.r * Math.sqrt((p + 0.5) / PILES_PER_FIELD);
        const s = 0.95 + ((p * 37) % 5) * 0.12;
        const [arr, k] = this.heaps[(p * 7 + f) % this.heaps.length]!.next(WHITE, WHITE);
        this.quat.setFromAxisAngle(UP, a);
        this.tmp.compose(this.pos.set(d.x + Math.cos(a) * r, base, d.z + Math.sin(a) * r), this.quat, this.scl.set(s, s, s));
        this.tmp.toArray(arr, k * 16);
      }
    }
    for (const h of this.heaps) h.end();
  }

  /** How many health bars show over units. */
  get unitBars(): number {
    return this.barFills.count;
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
    this.ghostModel?.begin(2);
    this.ghostModel?.end();
    this.ghostModel = null;
    if (!g || aimed) {
      this.ghostMesh.visible = false;
      this.rangeMark.visible = false;
      return;
    }
    const t = BUILDINGS[g.type]!;
    const cells = g.cells ?? [g.tx, g.ty];
    const n = Math.min(GHOST_MAX, cells.length >> 1);
    let model = this.ghosts.get(g.type);
    if (!model) {
      const parts = BUILDING_MODELS[t.id]!;
      model = this.model((k) => {
        parts.base(k);
        parts.top?.(k);
      }, GHOST_MAX, this.ghostMaterial);
      model.mesh.renderOrder = 4;
      this.ghosts.set(g.type, model);
    }
    this.ghostModel = model;
    model.begin();
    for (let k = 0; k < n; k++) {
      const x = cells[2 * k]! + t.w / 2;
      const z = cells[2 * k + 1]! + t.h / 2;
      const base = this.heightAt(x, z);
      const colour = (g.fits ? g.fits[k] : g.ok) ? GHOST_OK : GHOST_BAD;
      this.tmp.makeScale(t.w, 0.18, t.h).setPosition(x, base, z);
      this.ghostMesh.setMatrixAt(k, this.tmp);
      this.ghostMesh.setColorAt(k, colour);
      writeYaw(...model.next(colour, colour, 0, RUNNING), 1, 0, x, base, z);
    }
    model.end();
    this.ghostMesh.count = n;
    this.ghostMesh.instanceMatrix.needsUpdate = true;
    this.ghostMesh.instanceColor!.needsUpdate = true;
    this.ghostMesh.visible = true;
    this.showRange(t, g.tx, g.ty);
  }

  /** The circle around a defense (how far it fires), a repair building (how far it mends), Catalyst Vats or a Scrubber Tower (how far it clears gas). */
  private showRange(t: BuildingType, tx: number, ty: number): void {
    const mends = helpsNear(t);
    const reach = (t.mends || t.heals ? ECONOMY.bayRadius : mends ? t.scrubTiles * SUB : defenseReach(t)) / SUB;
    this.rangeMark.visible = reach > 0;
    if (reach > 0) {
      const close = mends ? 0 : WEAPONS[t.weapon]!.minRange;
      this.closeMark.visible = close > 0;
      if (close > 0) this.layClose(tx + t.w / 2, ty + t.h / 2, (close + ((Math.max(t.w, t.h) * SUB) >> 1)) / SUB);
      this.layRange(tx + t.w / 2, ty + t.h / 2, reach, !mends);
      for (const m of this.rangeMaterials) m.color.copy(mends ? RANGE_REPAIR : WEAPONS[t.weapon]!.ground ? RANGE_GROUND : RANGE_AIR);
    }
  }

  /** Lays the disc a defense can't fire into on the ground round (x, z). */
  private layClose(x: number, z: number, reach: number): void {
    for (const part of this.closeMark.children as THREE.Mesh[]) {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute;
      const share = part.geometry.getAttribute('share') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const r = share.getY(i) * reach;
        const [dx, dz] = [Math.cos(share.getX(i)) * r, Math.sin(share.getX(i)) * r];
        pos.setXYZ(i, dx, this.heightAt(x + dx, z + dz) + 0.12, dz);
      }
      pos.needsUpdate = true;
    }
  }

  /** Lays the range circle on the ground round (x, z). From a plateau it reaches farther over low ground (`shoots`). */
  private layRange(x: number, z: number, reach: number, shoots: boolean): void {
    const [ox, oz, or] = this.rangeShown;
    if (ox === x && oz === z && or === reach) return;
    this.rangeShown = [x, z, reach];
    this.rangeMark.position.set(x, 0, z);
    const bonus = shoots && this.high(x, z) ? COMBAT.highGroundRange / SUB : 0;
    for (const part of this.rangeParts) {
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
    // A selected repair building, Scrubber Tower or Bastion Cannon shows its reach, unless a building being placed is showing its own.
    if (!this.ghostMesh.visible) {
      const t = m?.type === undefined ? undefined : BUILDINGS[m.type]!;
      if (m && t && (helpsNear(t) || (WEAPONS[t.weapon]?.minRange ?? 0) > 0)) this.showRange(t, m.tx, m.ty);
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelScale) * this.sharp);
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

  /** Gives a picture of a unit or building type to `use`, now or a few frames later. */
  picture(what: 'unit' | 'building', type: number, use: (src: string) => void): void {
    this.portraits.ask(`${what} ${type}`, use);
  }

  private sitter(key: string): Sitter {
    const [what, n] = key.split(' ');
    const type = Number(n);
    const unit = what === 'unit' ? UNITS[type]! : null;
    const faction = unit ? unit.faction : BUILDINGS[type]!.faction;
    const { base, top } = unit ? this.modelOf(type) : this.buildingModel(type);
    return { base, top, body: FACTION_COLOURS[faction] ?? (unit ? TEAM_COLOURS[0]! : TECH_COLOUR), trim: FACTION_TRIMS[faction] ?? (unit ? TEAM_COLOURS[0]! : NOBODYS), size: unit?.look === 'infantry' ? soldierSize(unit.radius) : 1 };
  }

  /** Told of every sound on the map as its effect starts. */
  hear: Hear = () => {};

  /** Adds the engines, fires, plants and gas near the view to what is heard. */
  noises(to: Around): void {
    for (let i = 0; i < this.drawFlags.length; i++) {
      const flags = this.drawFlags[i]!;
      if (!(flags & FLAG_ALIVE)) continue;
      const look = UNITS[flags >> FLAG_TYPE_SHIFT]?.look;
      const engine = look && engineOf(look);
      if (!engine) continue;
      // What stands still idles quietly; aircraft never stand still.
      const loud = engine === 'rotors' ? 0.4 : 0.32 * this.moving[i]! + (engine === 'treads' ? 0.03 : 0);
      if (loud > 0.02) to.add(engine, this.drawX[i]!, this.drawZ[i]!, look === 'colossus' ? loud * 2.5 : loud);
    }
    for (const b of this.standing) {
      const t = BUILDINGS[b.type]!;
      if (b.risen < 0 && b.health < BURNS_BELOW && t.role !== 'wall' && t.role !== 'fence') to.add('fire', b.cx, b.cz, 0.6);
      if (b.risen < 0 && !b.out && t.power > 0) to.add('hum', b.cx, b.cz, 0.22);
    }
    for (const [c, p] of this.gasTiles) if (p.goal > 0) to.add('gas', (c % this.mapWidth) + 0.5, Math.floor(c / this.mapWidth) + 0.5, 0.12);
  }

  /** The middles of the buildings going up now. */
  sites(): [number, number][] {
    return this.standing.filter((b) => b.working && b.risen >= 0).map((b) => [b.cx, b.cz]);
  }

  /** Starts effects for rules events (shots, destroyed tanks) that just arrived. */
  addEvents(events: Int32Array, now: number): void {
    let shots = 0;
    for (let e = 0; e < events.length; e += EVENT_STRIDE) if (events[e] === EV_FIRED) shots++;
    const every = Math.ceil(shots / BUSY);
    for (let e = 0; e < events.length; e += EVENT_STRIDE) {
      const type = events[e]!;
      if (type === EV_FIRED) {
        shots++;
        const unit = events[e + 1]!;
        const sx = events[e + 2]! / SUB;
        const sy = events[e + 3]! / SUB;
        const ex = events[e + 4]! / SUB;
        const ey = events[e + 5]! / SUB;
        if (unit < 0) this.gunFired.set(-1 - unit, now);
        else if (unit < this.lastFire.length) this.lastFire[unit] = now;
        // A planted charge sits where it was put until it blows.
        const type = unit >= 0 && this.factions ? UNITS[this.drawFlags[unit]! >> FLAG_TYPE_SHIFT] : undefined;
        const charge = type && type.weapon >= 0 && WEAPONS[type.weapon]!.fuse > 0;
        // Weapons that chain are lightning from the start: a bolt, not a shell.
        // Of two weapons, the second is the one for aircraft.
        const fired = this.weaponOf(unit, (type && type.second >= 0 && this.airAt(ex, ey) > 0 ? type.second : type?.weapon) ?? -1);
        const from = this.heightAt(sx, sy) + (type && AIR_LOOKS.has(type.look) ? AIR_HEIGHT - 0.9 : type?.look === 'colossus' ? COLOSSUS_GUNS - TURRET_Y : 0);
        const to = this.heightAt(ex, ey) + (fired?.air ? this.airAt(ex, ey) : 0);
        if (fired) {
          const shot = shotSound(fired);
          if (shot) this.hear(shot[0], sx, sy, shot[1]);
          const hit = hitSound(fired);
          if (hit[1] > 0) this.hear(hit[0], ex, ey, hit[1], events[e + 6]! * this.updateMs);
        }
        if (fired && fired.pierce > 0) {
          // Right through, out to its full range.
          const far = fired.range / SUB / (Math.hypot(ex - sx, ey - sy) || 1);
          const [bx, bz] = [sx + (ex - sx) * Math.max(1, far), sy + (ey - sy) * Math.max(1, far)];
          this.boltList.push({ ax: sx, ay: from + 1.3, az: sy, bx, by: this.heightAt(bx, bz) + 0.7, bz, start: now, life: BEAM_MS, beam: true });
          this.blasts.muzzle(sx, from + 1.3, sy, ex - sx, ey - sy, 1.6, now, true);
          this.blasts.sparks(ex, to + 0.6, ey, 8, 5, now);
        } else if (fired && fired.chain > 0) {
          const up = unit < 0 ? 2 : type?.look === 'infantry' ? 0.5 : TURRET_Y;
          this.boltList.push({ ax: sx, ay: from + up, az: sy, bx: ex, by: to + 0.45, bz: ey, start: now });
          if (shots % every === 0) {
            this.blasts.crackle(ex, to + 0.5, ey, now);
            this.blasts.shock(ex, to + 0.6, ey, unit < 0 ? 2.4 : 1.5, now);
          }
        } else if (fired && fired.cone > 0) {
          this.spray(sx, from + (unit < 0 ? 1.05 : 0.55), sy, ex, to + 0.4, ey, fired.cone * ANGLE_TO_RAD, now, fired.slow > 0 ? CONCRETE : GAS_LIGHT);
        } else if (fired && fired.melee > 0) {
          // A blow, not a shot: only the hit shows.
          this.blasts.ping(ex, to + 0.5, ey, now);
          this.blasts.earth(ex, ey, 0.4, now);
        } else {
          const soldier = type?.look === 'infantry';
          const lands = now + events[e + 6]! * this.updateMs;
          const far = Math.hypot(ex - sx, ey - sy);
          const damage = fired?.damage ?? 20;
          const power = Math.sqrt(damage / BIG_SHOT);
          const kind = fired?.type ?? -1;
          const thin = kind === DMG_BALLISTIC || kind === DMG_FLAK;
          const up = unit < 0 ? 1.15 : soldier ? 0.5 : TURRET_Y;
          const drawn = shots % every === 0 || damage >= SMOKY_SHOT;
          this.shellList.push({
            // A planted charge sits where it was put until it blows.
            ...(charge ? { sx: ex, sy: ey, from: to - TURRET_Y } : { sx, sy, from: from + up - TURRET_Y }),
            ex,
            ey,
            to,
            start: now,
            dur: events[e + 6]! * this.updateMs,
            colour: thin ? SHELL_COLOURS.tracer : kind === DMG_ELECTRIC ? SHELL_COLOURS.electric : kind === DMG_CHEMICAL ? SHELL_COLOURS.acid : SHELL_COLOURS.shell,
            long: thin ? 1 : kind === DMG_ELECTRIC ? 1.3 : kind === DMG_CHEMICAL ? 0.45 + power * 0.2 : 0.7 + power * 0.5,
            thick: thin ? 0.05 : 0.08 + power * 0.07,
            lob: fired && fired.over > 0 && fired.splash > 0 ? far * 0.24 : kind === DMG_CHEMICAL && soldier ? far * 0.2 : 0.15,
            smoky: kind === DMG_EXPLOSIVE && damage >= SMOKY_SHOT && !charge,
          });
          if (!charge && drawn) {
            // From the end of the barrel, not the middle of the tank.
            const out = Math.min(far * 0.4, unit < 0 ? 1.2 : soldier ? 0.5 : 0.9) / (far || 1);
            const loud = kind === DMG_CHEMICAL ? 0.3 : thin ? 0.35 : power * (soldier ? 0.7 : 1);
            this.blasts.muzzle(sx + (ex - sx) * out, from + up, sy + (ey - sy) * out, ex - sx, ey - sy, loud, now, kind === DMG_ELECTRIC);
          }
          if (kind === DMG_FLAK) this.blasts.flak(ex, to + 0.4, ey, lands);
          else if (kind === DMG_CHEMICAL) this.blasts.acid(ex, to, ey, 0.6 + power * 0.4, lands);
          else if (charge) this.blasts.explode(ex, to + 0.3, ey, 1.5, lands);
          else if (kind === DMG_EXPLOSIVE && damage > 30) this.blasts.explode(ex, to + 0.35, ey, 0.25 + power * 0.45 + fired!.splash / SUB / 4, lands);
          else if (drawn) this.blasts.ping(ex, to + 0.45, ey, lands, kind === DMG_ELECTRIC ? SHELL_COLOURS.electric : undefined);
        }
      } else if (type === EV_ARC) {
        const [ax, az, bx, bz] = [1, 2, 3, 4].map((k) => events[e + k]! / SUB) as [number, number, number, number];
        this.boltList.push({ ax, ay: this.heightAt(ax, az) + this.airAt(ax, az) + 0.45, az, bx, by: this.heightAt(bx, bz) + this.airAt(bx, bz) + 0.45, bz, start: now });
      } else if (type === EV_STRIKE) {
        const strike = events[e + 5] === STRIKE_HIT ? BUILDINGS[events[e + 1]!]?.strike : null;
        if (strike) this.strikeHits(strike.kind, events[e + 2]! / SUB, events[e + 3]! / SUB, strike.tiles, now);
      } else if (type === EV_CRATE) {
        this.hear('whoosh', events[e + 2]! / SUB, events[e + 3]! / SUB, 0.35);
      } else if (type === EV_CRATE_OPENED) {
        const [x, z] = [events[e + 2]! / SUB, events[e + 3]! / SUB];
        this.hear('crate', x, z, 1);
        this.blasts.earth(x, z, 0.7, now, BOARDS);
        this.blasts.sparks(x, this.heightAt(x, z) + 0.6, z, 14, 3.6, now);
      } else if (type === EV_BURROW) {
        this.blasts.earth(events[e + 2]! / SUB, events[e + 3]! / SUB, events[e + 4] === 1 ? 0.8 : 1.6, now);
        this.hear('earth', events[e + 2]! / SUB, events[e + 3]! / SUB, events[e + 4] === 1 ? 0.4 : 0.9);
      } else if (type === EV_LEAP) {
        const dur = events[e + 6]! * this.updateMs;
        this.leaps.set(events[e + 1]!, { start: now, dur });
        this.blasts.earth(events[e + 4]! / SUB, events[e + 5]! / SUB, 1.2, now + dur);
        this.hear('punch', events[e + 4]! / SUB, events[e + 5]! / SUB, 1, dur);
      } else if (type === EV_PATCH) {
        const [x, z, bx, bz] = [2, 3, 4, 5].map((k) => events[e + k]! / SUB) as [number, number, number, number];
        const welds = UNITS[this.drawFlags[events[e + 1]!]! >> FLAG_TYPE_SHIFT]?.engineer === 1;
        if (welds) {
          // An Engineer's torch, on the side of the building toward them.
          const near = 0.55 / (Math.hypot(bx - x, bz - z) || 1);
          const [wx, wz] = [x + (bx - x) * near, z + (bz - z) * near];
          this.hear('weld', x, z, 0.5);
          for (let k = 0; k < 3; k++) this.blasts.crackle(wx, this.heightAt(wx, wz) + 0.75, wz, now + k * 240);
          continue;
        }
        this.hear('pump', x, z, 0.5);
        for (let k = 0; k < 3; k++) {
          this.blasts.spurt([x, this.heightAt(x, z) + 0.9, z], [bx, this.heightAt(bx, bz) + 0.8, bz], 0.7, now + k * 160, SPRAY_MS * 1.5, CONCRETE);
        }
      } else if (type === EV_PULSE) {
        const [x, z, r] = [2, 3, 4].map((k) => events[e + k]! / SUB) as [number, number, number];
        const y = this.heightAt(x, z) + 0.6;
        this.hear('powerDown', x, z, 0.6);
        this.blasts.pulse(x, y - 0.2, z, r * 2.3, now, PULSE_MS * 1.6);
        for (let k = 0; k < PULSE_BOLTS; k++) {
          const a = (k / PULSE_BOLTS) * 2 * Math.PI;
          this.boltList.push({ ax: x, ay: y, az: z, bx: x + Math.cos(a) * r, by: y, bz: z + Math.sin(a) * r, start: now, life: PULSE_MS });
        }
      } else if (type === EV_DESTROYED) {
        const lost = this.factions ? UNITS[events[e + 4]!] : undefined;
        const small = lost?.look === 'infantry';
        const x = events[e + 2]! / SUB;
        const y = events[e + 3]! / SUB;
        const flew = lost !== undefined && AIR_LOOKS.has(lost.look);
        const y0 = this.heightAt(x, y);
        if (small) {
          this.blasts.fallen(x, y, now);
          this.hear('thud', x, y, 0.25);
        } else {
          const size = lost ? 0.7 + Math.min(1.3, lost.hp / 900) : 1;
          this.hear(size > 1.3 ? 'bigBlast' : 'blast', x, y, Math.min(1, 0.5 + size * 0.3));
          if (flew) this.hear('blast', x, y, 0.6, 480);
          this.blasts.explode(x, y0 + (flew ? AIR_HEIGHT : 0.5), y, size, now, flew ? 'any' : lost && WALKER_LOOKS.has(lost.look) ? 'wreck' : 'fuel');
          // It comes down burning.
          for (let k = 0; flew && k < 8; k++) this.blasts.burn(x, y0 + AIR_HEIGHT * (1 - (k / 8) ** 2), y, 0.6, now + k * 60);
          if (flew) this.blasts.explode(x, y0 + 0.3, y, 0.7, now + 480);
        }
      } else if (type === EV_BUILDING_LOST) {
        const o = events[e + 1]! * BUILDING_STRIDE;
        const t = BUILDINGS[events[e + 2]!];
        if (t && o + BUILDING_STRIDE <= this.lastBuildings.length) {
          const x = this.lastBuildings[o + BS_TX]! + t.w / 2;
          const y = this.lastBuildings[o + BS_TY]! + t.h / 2;
          this.blasts.collapse(x, y, t.w, t.h, now);
          if (t.role === 'wall' || t.role === 'fence') this.hear('thud', x, y, 0.6);
          else {
            this.hear('bigBlast', x, y, 0.8);
            this.hear('collapse', x, y, 0.5 + Math.min(0.5, (t.w * t.h) / 14), 120);
          }
        }
      }
    }
  }

  /** Puffs fanned over a spray's cone (`half` to each side, in radians). */
  private spray(ax: number, ay: number, az: number, x: number, y: number, z: number, half: number, now: number, colour: THREE.Color): void {
    const far = Math.hypot(x - ax, z - az);
    const way = Math.atan2(z - az, x - ax);
    for (let k = 0; k < SPRAY_PUFFS; k++) {
      const a = way + ((2 * k) / (SPRAY_PUFFS - 1) - 1) * half * 0.8;
      const d = far * (k % 2 ? 0.75 : 1);
      this.blasts.spurt([ax, ay, az], [ax + Math.cos(a) * d, y, az + Math.sin(a) * d], 0.55 + far * 0.24, now + k * 25, SPRAY_MS, colour);
    }
  }

  /** Wrecks in sight (WRECK_STRIDE values each) at rules update `tick`, or null for none. */
  setWrecks(buf: Int32Array | null, tick: number): void {
    const n = buf ? Math.min(MAX_WRECKS, buf.length / WRECK_STRIDE) : 0;
    this.wrecks.begin(this.level);
    for (let k = 0; k < n; k++) {
      const o = k * WRECK_STRIDE;
      const x = buf![o]! / SUB;
      const z = buf![o + 1]! / SUB;
      // Every wreck lies its own way, tilted.
      const a = (buf![o]! * 31 + buf![o + 1]!) % 6.283;
      const sink = Math.min(1, (buf![o + 3]! - tick) / WRECK_SINK_TICKS);
      writeYaw(...this.wrecks.next(WHITE, WHITE), Math.cos(a), Math.sin(a), x, this.heightAt(x, z) - (1 - sink) * 0.8, z, 0.05, -0.04);
    }
    this.wrecks.end();
  }

  /** The crates the player knows of (CRATE_SHOWN values each), or null for none. */
  setCrates(buf: Int32Array | null, now: number): void {
    this.crateList = [];
    for (let o = 0; buf && o < buf.length; o += CRATE_SHOWN) this.crateList.push({ x: buf[o]! / SUB, z: buf[o + 1]! / SUB, lands: buf[o + 2] ? now + buf[o + 2]! * this.updateMs : 0 });
  }

  /** Crates drawn. */
  get cratesShown(): number {
    return this.crateList.length;
  }

  private drawCrates(now: number): void {
    this.crates.begin(this.level);
    this.chutes.begin(this.level);
    const fall = CRATES.fallTicks * this.updateMs;
    for (const { x, z, lands } of this.crateList) {
      const left = Math.max(0, (lands - now) / fall);
      const y = this.heightAt(x, z) + left * CRATE_DROP;
      // It swings below its parachute, and lies as it landed.
      const turn = x * 1.7 + z * 0.9 + left * 1.4;
      const sway = left > 0 ? Math.sin(now / 420 + x) * 0.12 * Math.min(1, left * 4) : 0;
      writeYaw(...this.crates.next(WHITE, WHITE), Math.cos(turn), Math.sin(turn), x + sway, y, z, sway, 0);
      if (left > 0) writeYaw(...this.chutes.next(WHITE, WHITE), Math.cos(turn), Math.sin(turn), x + sway, y, z, sway, 0);
      if (left > 0) this.falling.add(x * 1000 + z);
      else if (this.falling.delete(x * 1000 + z)) this.blasts.earth(x, z, 0.8, now);
    }
    this.crates.end();
    this.chutes.end();
  }

  /** The health left of each bridge, 0 for one that fell; or null where they can't be destroyed. Those that fell before a match was loaded are just gone. */
  setBridges(hp: Int32Array | null, now: number): void {
    const map = this.map;
    if (!hp || !map || !this.land) return;
    const quiet = this.bridges === null;
    const was = this.bridges;
    this.bridges = hp;
    bridgesOf(map).forEach((at, k) => {
      if (hp[k]! > 0 || was?.[k] === 0) return;
      this.dropBridge(k, at);
      if (quiet) return;
      const [x, z, w, h] = at;
      const [cx, cz] = [x + w / 2, z + h / 2];
      const [long, wide] = [Math.max(w, h), Math.min(w, h)];
      for (let n = 0; n < long; n += 3) {
        const off = n + 1.5 - long / 2;
        const [px, pz] = w >= h ? [cx + off, cz] : [cx, cz + off];
        this.blasts.explode(px, 0.4, pz, 0.8 + wide * 0.08, now + Math.abs(off) * 70);
        this.blasts.earth(px, pz, 1.8, now + Math.abs(off) * 70 + 120, SPLASH);
      }
      this.hear('bigBlast', cx, cz, 1.4);
      this.hear('collapse', cx, cz, 1.2, 150);
      this.hear('acidSplash', cx, cz, 0.8, 420);
    });
  }

  /** From now on there is water where bridge k was. */
  private dropBridge(k: number, [x, y, w, h]: readonly number[]): void {
    const map = this.map!;
    const kind = map.ground.kind.slice();
    for (let ty = y!; ty < y! + h!; ty++) for (let tx = x!; tx < x! + w!; tx++) if (kind[ty * map.width + tx] === BRIDGE) kind[ty * map.width + tx] = WATER;
    this.map = { ...map, ground: { ...map.ground, kind } };
    this.heights = new Heights(this.map.ground);
    this.land!.dropBridge(k, this.map, this.heights);
  }

  /** The map as it is now, for the minimap. */
  get ground(): MapDef | null {
    return this.map;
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
    this.strikes.set(buf, tick, now, this.updateMs);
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
      this.hear('quake', x, z, 2);
      // Pile after pile, from one corner to the other.
      for (let k = 0; k < 16; k++) {
        const [px, pz] = [x + ((k % 4) - 1.5) * (n / 4), z + (Math.floor(k / 4) - 1.5) * (n / 4)];
        const start = now + ((k * 7) % 16) * 45;
        this.blasts.earth(px, pz, 1.4, start);
        if (k % 3 === 0) this.blasts.explode(px, this.heightAt(px, pz) + 0.3, pz, 1, start);
      }
    } else if (kind === 'slug') {
      this.blasts.explode(x, y + 0.6, z, 3, now);
      this.hear('bigBlast', x, z, 2);
      this.hear('collapse', x, z, 1, 100);
      for (let k = 0; k < 8; k++) this.blasts.earth(x + Math.cos(k * 0.785) * n * 0.45, z + Math.sin(k * 0.785) * n * 0.45, 1.7, now + 60);
    } else if (kind === 'blackout') {
      this.hear('powerDown', x, z, 2);
      this.hear('zap', x, z, 1);
      this.blasts.strike(x, z, 9, now);
      for (let k = 0; k < 4; k++) this.blasts.strike(x + Math.cos(k * 1.57 + 0.5) * n * 0.3, z + Math.sin(k * 1.57 + 0.5) * n * 0.3, 6, now + 130 + k * 110);
      this.blasts.pulse(x, y + 0.5, z, n * 1.5, now + 60, PULSE_MS * 3);
      this.boltList.push({ ax: x, ay: y + 22, az: z, bx: x, by: y + 0.4, bz: z, start: now, life: PULSE_MS * 1.5 });
      for (let ring = 0; ring < 3; ring++) {
        const n0 = PULSE_BOLTS / 2;
        for (let k = 0; k < n0; k++) {
          const a = ((k + ring / 3) / n0) * 2 * Math.PI;
          const far = (n / 2) * (0.6 + ring * 0.35);
          this.boltList.push({ ax: x, ay: y + 0.8, az: z, bx: x + Math.cos(a) * far, by: y + 0.6, bz: z + Math.sin(a) * far, start: now + ring * 140, life: PULSE_MS });
        }
      }
    } else {
      this.hear('acidSplash', x, z, 2);
      this.hear('whoosh', x, z, 0.8);
      this.blasts.toxic(x, z, n * 0.6, now);
      for (let k = 0; k < 5; k++) this.blasts.toxic(x + Math.cos(k * 1.26) * n * 0.32, z + Math.sin(k * 1.26) * n * 0.32, n * 0.3, now + 120 + k * 70);
      for (let k = 0; k < 24; k++) {
        const a = k * 2.4;
        const r = (n / 2) * Math.sqrt((k + 1) / 24);
        this.blasts.spurt([x, y + 3, z], [x + Math.cos(a) * r, y + 0.8, z + Math.sin(a) * r], 3, now + k * 15, 1250, GAS_LIGHT);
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
    this.portraits.takeNext((key) => this.sitter(key));
    count = Math.min(count, MAX_UNITS);
    const samePrev = prev.length === next.length;
    const level = this.unitLevel();
    for (const m of this.models.values()) {
      m.base.begin(level);
      m.top?.begin(level);
    }
    this.slung.begin(level);
    const shade = this.unitShade.instanceMatrix.array as Float32Array;
    let ns = 0;
    let shown = 0;
    kitTime.value = (now / 1000) % 3600;
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.tmp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const dm = this.banks.instanceMatrix.array as Float32Array;
    let nf = 0;
    this.flying.length = 0;
    this.drawAir.fill(0, 0, count);
    this.drawTall.fill(0, 0, count);
    const shake = now - this.lastEarth >= EARTH_MS;
    if (shake) this.lastEarth = now;
    let nd = 0;
    const body = this.col;
    for (let i = 0; i < count; i++) {
      const o = i * UNIT_STRIDE;
      const flags = next[o + U_FLAGS]!;
      const state = next[o + U_STATE]!;
      // A soldier inside a building isn't drawn, picked or selected.
      if (!(flags & FLAG_ALIVE) || state & STATE_INSIDE) {
        this.drawFlags[i] = 0;
        // The player's own Tunnel Boring Machine: the ground stirs where it is going to come up.
        if (flags & FLAG_ALIVE && state & STATE_BURIED && shake) this.blasts.earth(next[o + U_X]! / SUB, next[o + U_Y]! / SUB, 0.3, now);
        continue;
      }
      const type = UNITS[flags >> FLAG_TYPE_SHIFT];
      const team = (flags >> FLAG_OWNER_SHIFT) & FLAG_OWNER_MASK;
      // Don't slide a unit that just came back from its old spot.
      const smooth = samePrev && (prev[o + U_FLAGS]! & FLAG_ALIVE) !== 0 && !(prev[o + U_STATE]! & STATE_INSIDE);
      const nx = next[o + U_X]! / SUB;
      const ny = next[o + U_Y]! / SUB;
      const x = smooth ? lerp(prev[o + U_X]! / SUB, nx, t) : nx;
      const y = smooth ? lerp(prev[o + U_Y]! / SUB, ny, t) : ny;
      const hull = smooth ? lerpAngle(prev[o + U_HULL]!, next[o + U_HULL]!, t) : next[o + U_HULL]!;
      const turret = smooth ? lerpAngle(prev[o + U_TURRET]!, next[o + U_TURRET]!, t) : next[o + U_TURRET]!;
      const ha = hull * ANGLE_TO_RAD;
      const [hcos, hsin] = [Math.cos(ha), Math.sin(ha)];
      // How far it went since the last frame, and whether forward or back.
      const way = this.drawFlags[i]! & FLAG_ALIVE ? (x - this.drawX[i]!) * hcos + (y - this.drawZ[i]!) * hsin : 0;
      if (Math.abs(way) < 2) this.driven[i]! += way;
      this.moving[i]! += ((Math.abs(way) > 0.002 ? 1 : 0) - this.moving[i]!) * 0.2;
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
          this.blasts.sparks(x, g + 1, y, 2, 1.6, now, SHELL_COLOURS.electric, SHELL_COLOURS.electric);
        }
      }
      const flies = type !== undefined && AIR_LOOKS.has(type.look);
      const soldier = type?.look === 'infantry';
      // It bobs a little, each in its own time.
      let up = flies ? g + AIR_HEIGHT + Math.sin(now / 420 + i) * 0.06 : g;
      if (flies) {
        this.drawY[i] = g + AIR_HEIGHT - 0.4;
        this.drawAir[i] = 1;
        this.flying.push(i);
      } else if (soldier) {
        const leap = this.leaps.get(i);
        const p = leap ? (now - leap.start) / leap.dur : 1;
        if (leap && p >= 1) this.leaps.delete(i);
        if (p < 1) up += Math.sin(Math.max(0, p) * Math.PI) * LEAP_HEIGHT;
        if (type.radius > 450) this.drawTall[i] = 1.1 + up - g;
      } else if (type) this.drawTall[i] = TALL[type.look] ?? 0;
      this.ball.center.set(x, up, y);
      if (!this.frustum.intersectsSphere(this.ball)) continue;
      shown++;

      const model = this.modelOf(type?.index ?? 0);
      const [far, moves] = [this.driven[i]!, this.moving[i]!];
      const ta = turret * ANGLE_TO_RAD;
      const [tcos, tsin] = [Math.cos(ta), Math.sin(ta)];
      if (soldier) {
        // Soldiers face where they aim.
        const size = soldierSize(type.radius);
        const age = now - this.lastFire[i]!;
        const [arr, k] = model.base.next(body, trim, far, moves, age < RECOIL_MS ? RECOIL_DIST * (1 - age / RECOIL_MS) : 0);
        writeYawScaled(arr, k, tcos, tsin, x, up, y, size);
        if (level < 2 && ns < MAX_UNITS) writeSheet(shade, ns++, tcos, tsin, x, g + SHADE_UP, y, 0.62 * size, 0.74 * size, slopeX, slopeZ);
        if (state & STATE_DUG && nd < MAX_IN_MATCH) writeYaw(dm, nd++, 1, 0, x, g, y, slopeX, slopeZ);
        continue;
      }
      if (flies) {
        // Its nose dips as it flies on.
        writeYaw(...model.base.next(body, trim, i * 0.31, moves), hcos, hsin, x, up, y, -0.1 * moves * hcos, -0.1 * moves * hsin);
        if (nf < MAX_IN_MATCH) writeYaw(this.airShadows.instanceMatrix.array as Float32Array, nf++, 1, 0, x, g, y, slopeX, slopeZ);
        if (type.look === 'crane') {
          // A vehicle hangs below it, or else the Pillbox it has ready.
          if (state >> STATE_VEHICLES_SHIFT > 0) writeYaw(...this.modelOf(this.cargo).base.next(body, trim), hcos, hsin, x, up - 1.6, y);
          else if (next[o + U_COOL] === 0) writeYaw(...this.slung.next(body, trim), hcos, hsin, x - hcos * 0.2, up - 1.45, y - hsin * 0.2);
        }
        continue;
      }
      this.wear(i, type, model.gear, next[o + U_HP]!, state, x, g, y, hcos, hsin, now);
      const age = now - this.lastFire[i]!;
      const kick = age < RECOIL_MS ? RECOIL_DIST * (1 - age / RECOIL_MS) : 0;
      writeYaw(...model.base.next(body, trim, far, moves, kick), hcos, hsin, x, g, y, slopeX, slopeZ);
      if (ns < MAX_UNITS) writeSheet(shade, ns++, hcos, hsin, x, g + SHADE_UP, y, model.long * SHADE_WIDE, model.wide * SHADE_WIDE, slopeX, slopeZ);
      if (model.top) writeYaw(...model.top.next(body, trim, far, moves, kick), tcos, tsin, x, g, y, slopeX, slopeZ);
    }
    for (let i = count; i < this.drawnCount; i++) this.drawFlags[i] = 0;
    this.drawnCount = count;
    for (const m of this.models.values()) {
      m.base.end();
      m.top?.end();
    }
    this.slung.end();
    this.inView = shown;
    show(this.unitShade, ns);
    show(this.banks, nd);
    show(this.airShadows, this.shadows ? 0 : nf);
    this.drawBuildings(now);
    this.drawFields();
    this.drawCrates(now);
    this.updateSelection(next, count);
    this.glideFog(FOG_STEP);
    this.updateEffects(now);
  }

  /** Whether something that happens every `each` ms, for thing number `own`, happens in this picture. */
  private due(now: number, each: number, own: number): boolean {
    const off = own * 0.618;
    return Math.floor(now / each + off) !== Math.floor(this.lastNow / each + off);
  }

  /** What a vehicle leaves behind it: dust, marks on the ground, and smoke when it is damaged. It looks along (dx, dz). */
  private wear(i: number, type: (typeof UNITS)[number] | undefined, gear: Gear | null, hp: number, state: number, x: number, y: number, z: number, dx: number, dz: number, now: number): void {
    const most = !type || type.index === 0 ? CONFIG.tank.hp : fullHp(type.index, state & STATE_RANK, (state & STATE_PLATED) !== 0);
    const f = hp / most;
    if (f < SMOKES_BELOW && this.due(now, SMOKE_MS, i)) this.blasts.smoke(x - dx * 0.4, y + 0.8, z - dz * 0.4, 0.55, f < BURNS_BELOW ? 1 : 0.5, now);
    if (f < BURNS_BELOW * 0.7 && this.due(now, FIRE_MS * 1.4, i)) this.blasts.burn(x - dx * 0.4, y + 0.7, z - dz * 0.4, 0.45, now);
    if (this.moving[i]! < 0.4) return;
    // No dust, and no marks, on streets and bridges.
    const g = this.heights?.ground;
    const kind = g ? g.kind[Math.floor(z) * g.width + Math.floor(x)] : 0;
    if (kind === CITY || kind === BRIDGE) return;
    if (this.due(now, DUST_MS, i)) this.blasts.dust(x - dx * 0.9, z - dz * 0.9, 0.9, now);
    if (!gear || this.simpleModels || Math.abs(this.driven[i]! - this.marked[i]!) < MARK_EVERY) return;
    this.marked[i] = this.driven[i]!;
    this.effects.mark(gear.tracked ? MARK_TREADS : MARK_TYRES, x - dx * 0.4, z - dz * 0.4, dx, dz, MARK_EVERY * 1.1, gear.wide, now, MARK_MS);
  }

  /** Draws units in their simple version and the ground without close-ups, for slower devices. */
  setSimple(on: boolean): void {
    this.simpleModels = on;
    this.blasts.few = on;
    if (this.land) setPlain(this.land.ground, on);
  }

  /** From far away the small parts can't be seen, so they aren't drawn. */
  private get level(): number {
    const far = this.simpleModels || this.rig.distance > SIMPLE_FROM ? 2 : this.rig.distance > MIDDLE_FROM ? 1 : 0;
    return Math.max(far, this.eased);
  }
  /** Never closer than this level, when the device can't keep up (ease.ts). */
  eased = 0;
  /** The share of the dots to draw, across and down, when the device can't keep up (ease.ts). */
  sharp = 1;
  private drawnSharp = 1;

  /** How many units were in view in the last picture. */
  get crowd(): number {
    return this.inView;
  }

  /** The level for units: simpler still in a crowd. A little slack keeps it from flipping back and forth. */
  private unitLevel(): number {
    const [middle, simple] = [CROWD_MIDDLE, CROWD_SIMPLE].map((n, k) => (this.shownLevel > k ? n * 0.85 : n));
    this.shownLevel = Math.max(this.level, this.inView > simple! ? (this.rig.distance > SIMPLE_FROM ? BAREST : 2) : this.inView > middle! ? 1 : 0);
    return this.shownLevel;
  }
  private shownLevel = 0;

  /** `cell`: large faces are cut into pieces of about this size in the finest version, so that shade can lie on them. `shadow`: the version that throws the shadow. */
  private model(make: (k: Kit) => void, room?: number, material = this.material, cell = 0, shadow = BAREST): ModelMesh {
    // Buildings, whose shadows are large, have no use for the barest version.
    const levels = (shadow === BAREST ? [0, 1, 2, 3] : [0, 1, 2]).map((level) => {
      const kit = new Kit(level, level === 0 ? cell : 0);
      make(kit);
      return kit.geometry();
    });
    const m = new ModelMesh(stacked(levels), material, room, shadow);
    if (material === this.material) {
      m.mesh.castShadow = this.shadows;
      this.casters.push(m.mesh);
    }
    this.scene.add(m.mesh);
    return m;
  }

  /** The models of a unit type, built when the first of its kind comes into view. */
  private modelOf(type: number): UnitMeshes {
    let m = this.models.get(type);
    if (!m) {
      const make = UNIT_MODELS[UNITS[type]?.id ?? 'testTank'] ?? UNIT_MODELS.testTank!;
      const base = this.model(make.base);
      base.mesh.geometry.computeBoundingBox();
      const { min, max } = base.mesh.geometry.boundingBox!;
      m = { base, top: make.top ? this.model(make.top) : null, gear: gearOf(base.mesh.geometry), long: Math.min(max.x, -min.x) * 2, wide: max.z - min.z };
      m.base.begin(this.level);
      m.top?.begin(this.level);
      this.models.set(type, m);
    }
    return m;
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
    let better = 0;
    const cross = this.perks.instanceMatrix.array as Float32Array;
    const pip = this.pips.instanceMatrix.array as Float32Array;
    const chev = this.chevrons.instanceMatrix.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const rank = this.drawFlags[i]! & FLAG_ALIVE ? next[i * UNIT_STRIDE + U_STATE]! & STATE_RANK : 0;
      for (let c = 0; c < rank; c++) {
        this.pos.set(this.drawX[i]!, this.drawY[i]! + this.drawTall[i]! + BAR_Y + 0.35 + c * 0.24, this.drawZ[i]!);
        this.tmp.compose(this.pos, this.billboard, this.scl.set(1, 1, 1)).toArray(chev, ranks++ * 16);
      }
      const held = this.drawFlags[i]! & FLAG_ALIVE ? next[i * UNIT_STRIDE + U_STATE]! : 0;
      if (held & STATE_PERK && better < MAX_IN_MATCH) {
        this.pos.set(0.72, 0, 0).applyQuaternion(this.billboard);
        this.pos.x += this.drawX[i]!;
        this.pos.y += this.drawY[i]! + this.drawTall[i]! + BAR_Y;
        this.pos.z += this.drawZ[i]!;
        this.tmp.compose(this.pos, this.billboard, this.scl.set(1, 1, 1)).toArray(cross, better++ * 16);
      }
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
      if (!(this.drawFlags[i]! & FLAG_ALIVE)) continue;
      const x = this.drawX[i]!;
      const z = this.drawZ[i]!;
      const g = this.drawY[i]!;
      const owner = (this.drawFlags[i]! >> FLAG_OWNER_SHIFT) & FLAG_OWNER_MASK;
      const foe = this.foes[owner] === true;
      if (foe ? !this.frustum.containsPoint(this.pos.set(x, g + 1, z)) : !this.selected[i] && !this.underRepair(i, next)) continue;
      const type = UNITS[next[i * UNIT_STRIDE + U_FLAGS]! >> FLAG_TYPE_SHIFT];
      const wide = foe && type?.look === 'infantry' ? BAR_W_SOLDIER : BAR_W;
      if (this.selected[i]) this.layRing(ring, picked++, x, g, z, this.drawAir[i] === 1);
      const bar = g + this.drawTall[i]! + BAR_Y;
      this.pos.set(x, bar, z);
      const edge = this.playerColours[owner];
      if (edge) {
        this.scl.set(wide + BAR_EDGE, BAR_H + BAR_EDGE, 1);
        this.tmp.compose(this.pos, this.billboard, this.scl).toArray(back, backs * 16);
        writeColour(backCol, backs++, edge);
      }
      this.scl.set(wide + 0.08, BAR_H + 0.08, 1);
      this.tmp.compose(this.pos, this.billboard, this.scl).toArray(back, backs * 16);
      writeColour(backCol, backs++, BAR_BACK);
      const maxHp = !type || type.index === 0 ? CONFIG.tank.hp : fullHp(type.index, rank, (next[i * UNIT_STRIDE + U_STATE]! & STATE_PLATED) !== 0);
      const f = Math.max(0, Math.min(1, next[i * UNIT_STRIDE + U_HP]! / maxHp));
      // Start the fill at the bar's left edge, measured along the camera's right.
      this.pos.set(-wide / 2, 0, 0.01).applyQuaternion(this.billboard).add(this.scl.set(x, bar, z));
      this.scl.set(Math.max(0.001, wide * f), BAR_H, 1);
      this.tmp.compose(this.pos, this.billboard, this.scl).toArray(fill, k * 16);
      this.col.setHSL((f * 120) / 360, 0.85, 0.5);
      fillCol[k * 3] = this.col.r;
      fillCol[k * 3 + 1] = this.col.g;
      fillCol[k * 3 + 2] = this.col.b;
      k++;
    }
    show(this.perks, better);
    show(this.pips, aboard);
    show(this.chevrons, ranks);
    show(this.rings, picked);
    show(this.barBacks, backs);
    show(this.barFills, k);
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
    show(mesh, n);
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
    if (this.sharp !== this.drawnSharp) {
      // Just before a picture is drawn: changing the size empties the last one.
      this.drawnSharp = this.sharp;
      this.resize(this.width, this.height);
    }
    this.aimSun();
    if (this.land) {
      this.land.small.visible = this.level < 2;
      // Around a crowd nobody looks at the leaves. What is small shows no more than its middle version.
      const plants = Math.max(this.level, this.shownLevel > 1 ? 1 : 0);
      for (const p of this.land.plants) p.setLevel(plants);
      for (const p of this.land.pebbles) p.setLevel(Math.min(2, plants + 1));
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
    this.effects.clear();
    this.leaps.clear();
    this.gasTiles.clear();
    this.lastFire.fill(-1e9);
    this.markerList = [];
    this.queueSpots = [];
    this.strikes.set(null, 0, 0, this.updateMs);
    this.setGhost(null);
    this.setBuildingMark(null);
    this.setTargets(new Set(), [], new Set());
    this.selected.fill(0);
    this.drawFlags.fill(0);
  }

  private updateEffects(now: number): void {
    const ms = this.shells.instanceMatrix.array as Float32Array;
    const mc0 = this.shells.instanceColor!.array as Float32Array;
    this.shellList = this.shellList.filter((s) => now - s.start < s.dur);
    let k = 0;
    for (const s of this.shellList) {
      if (k >= this.shells.instanceMatrix.count) break;
      const at = (p: number): [number, number, number] => [lerp(s.sx, s.ex, p), lerp(s.from + TURRET_Y + 0.03, s.to + 0.45, p) + Math.sin(p * Math.PI) * s.lob, lerp(s.sy, s.ey, p)];
      const p = Math.max(0, (now - s.start) / s.dur);
      const here = at(p);
      const next = at(p + 0.02);
      // It points along its way, up and then down when it is lobbed.
      this.aim.set(next[0] - here[0], next[1] - here[1], next[2] - here[2]).normalize();
      this.quat.setFromUnitVectors(ALONG, this.aim);
      this.tmp.compose(this.pos.set(...here), this.quat, this.scl.set(s.long, s.thick, s.thick)).toArray(ms, k * 16);
      writeColour(mc0, k++, s.colour);
      if (s.smoky && this.due(now, TRAIL_MS, k)) this.blasts.smoke(here[0], here[1], here[2], 0.28, 0.2, now);
    }
    show(this.shells, k);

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
    show(this.bolts, k);

    this.drawGas(now);

    this.effects.draw(now);
    this.lastNow = now;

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
    show(this.markers, k);
  }

  /** Gas on the ground as soft puffs that drift a little. */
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
    show(this.gas, k);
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
const ALONG = new THREE.Vector3(1, 0, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
/** Where the sun stands, from what it shines on. */
const SUN_FROM = new THREE.Vector3(60, 105, -45);

/** Whether a building does something for what is near it: mends vehicles or clears gas. */
function helpsNear(t: BuildingType): boolean {
  return t.mends > 0 || t.scrubTiles > 0 || t.heals > 0;
}

/** A soft square, darkest in the middle: the shade under a thing. */
function shadeTexture(): THREE.DataTexture {
  const N = 64;
  const px = new Uint8Array(N * N * 4).fill(255);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const [dx, dy] = [Math.abs((x + 0.5) / N - 0.5) * 2, Math.abs((y + 0.5) / N - 0.5) * 2];
      const d = Math.pow(dx ** 4 + dy ** 4, 0.25);
      const t = Math.max(0, Math.min(1, (1 - d) / 0.55));
      px[(y * N + x) * 4 + 3] = Math.round(150 * t * t * (3 - 2 * t));
    }
  }
  const t = new THREE.DataTexture(px, N, N);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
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

/** writeYaw for a flat sheet, `long` and `wide`. */
function writeSheet(arr: Float32Array, k: number, c: number, s: number, x: number, y: number, z: number, long: number, wide: number, slopeX = 0, slopeZ = 0): void {
  writeYaw(arr, k, c, s, x, y, z, slopeX, slopeZ);
  const o = k * 16;
  for (let q = 0; q < 3; q++) {
    arr[o + q]! *= long;
    arr[o + 8 + q]! *= wide;
  }
}

/** Shows the first `count` of a mesh, and sends only those to the graphics chip. */
function show(m: THREE.InstancedMesh, count: number): void {
  m.count = count;
  m.visible = count > 0;
  if (count === 0) return;
  for (const a of [m.instanceMatrix, m.instanceColor]) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, count * a.itemSize);
    a.needsUpdate = true;
  }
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
