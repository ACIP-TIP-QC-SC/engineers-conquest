import * as A from './angle';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { ARMOR_STRUCTURE, BUILDINGS, COMBAT, ECONOMY, FACTIONS, FENCE_SHOCK, TECH, UNITS, WEAPONS, canGarrison, goesInto, labCapOf, placesFor, playerCapOf, type BuildingRole, type FieldDef, type MapDef, type Weapon } from './catalog';
import {
  CMD_BOARD,
  CMD_BUILD,
  CMD_BUILD_WALL,
  CMD_CANCEL_REPAIR,
  CMD_DEQUEUE,
  CMD_GARRISON,
  CMD_GET_OUT,
  CMD_MEND,
  CMD_RESEARCH,
  CMD_HARVEST,
  CMD_QUEUE,
  CMD_RALLY,
  CMD_PAUSE,
  CMD_REPAIR,
  CMD_SELL,
  CMD_UNLOAD,
  ORDER_ATTACK,
  ORDER_ATTACK_MOVE,
  ORDER_ENTER,
  ORDER_FORCE_FIRE,
  ORDER_GUARD,
  ORDER_HARVEST,
  ORDER_IDLE,
  ORDER_MEND,
  type Command,
} from './commands';
import {
  B_DONE,
  B_GONE,
  B_RISING,
  PLACE_NOT_BUILDABLE,
  PLACE_NO_HQ,
  PLACE_NO_LANDING,
  PLACE_NO_SCRAP,
  PLACE_OK,
  PLACE_UNREACHABLE,
  canPlace,
  siteReason,
  lockReason,
  thickens,
  type PlaceWorld,
  unitNeeds,
} from './placement';
import { FULL_CHARGE, EV_STRIKE, MAX_STRIKES, STRIKE_CHARGING, STRIKE_STRIDE, bestStrike, launchStrike, strikeWait, updateStrikes } from './strikes';
import { AI_STRIDE, LEVELS, think } from './computer';
import { ABOARD, EV_PATCH, World, type MatchSetup } from './world';
import { SMALL, WIDE, type TileMap } from './map';
import { reveal } from './fog';
import { pack, unpack, type Packed } from './save';
import { BRIDGE_HP, bridgesOf, hitBridge, sinkFallen } from './bridges';
import { CRATES, CRATE_STRIDE, MAX_CRATES, updateCrates } from './crates';
import type { Rect } from './config';

/**
 * Phase 3 base and economy rules (match mode): buildings, Scrap,
 * power, salvage fields, harvesters and Quarry Pits. Whole numbers only.
 * Scrap is kept in hundredths (cScrap) so build rates and the low-power
 * slowdown never need fractions.
 */

export interface Building {
  type: number;
  /** A player, or NEUTRAL for a tech building nobody has an Engineer in. */
  owner: number;
  tx: number;
  ty: number;
  state: number;
  /** cScrap paid so far; finished at cost * 100. */
  spent: number;
  hp: number;
  /** Unit types waiting to be made here, the first one in production. */
  queue: number[];
  /** cScrap paid so far for the first unit in the queue. */
  qSpent: number;
  /** Where new units drive to, in sub-tiles, or -1 for no rally point. */
  rallyX: number;
  rallyY: number;
  /** 1 while it is being repaired. */
  repairing: number;
  /** 1 while its construction or repair is paused. */
  paused: number;
  /** 1 when it went up or was repaired in the last update (0 when Scrap ran out). */
  working: number;
  /** Repair paid but not yet turned into a whole hit point (see repair()). */
  repairRem: number;
  /** Defenses: the unit being fired at (or -1), updates until the next shot, and the gun's facing. */
  target: number;
  reload: number;
  aim: number;
  /** The scripted opponent: how many units this building has been told to train. */
  aiNext: number;
  /** The update at which it last fired or took damage. */
  fought: number;
  /** One bit for each side that has seen it. */
  seenBy: number;
  /** Once it is gone: one bit for each side that hasn't seen that yet, and still goes round it. */
  ghostFor: number;
  /** What the player last saw of an enemy building: state (B_GONE for nothing), progress, HP and gun facing. */
  mState: number;
  mProgress: number;
  mHp: number;
  mAim: number;
  /** Tech buildings: whose it was then. */
  mOwner: number;
  /** Fence pylons: how far the live fence runs to the next pylon east (low 3 bits) and south (next 3 bits), in tiles; 0 for none. */
  link: number;
  /** The same as the other side last saw it. With more sides, six bits for each of them (see seenLink). */
  linkSeen: number;
  /** The update until which it is corroded and takes more damage. */
  corroded: number;
  /** The update until which a pulse keeps this defense switched off. */
  off: number;
  /** What it researches: a number in COMBAT.upgrades plus 1, or 0; and the hundredths of Scrap paid for it. */
  research: number;
  rSpent: number;
  /** A Capstone's charge, up to FULL_CHARGE. */
  charge: number;
}

export interface Player {
  faction: number;
  /** Scrap in hundredths. */
  cScrap: number;
  powerMade: number;
  powerUsed: number;
  /** Match results: units trained, units lost, enemy units destroyed, buildings lost, enemy buildings destroyed. */
  built: number;
  lost: number;
  killed: number;
  bLost: number;
  bKilled: number;
  /** With more than two players: 1 once their HQ fell. What they had left then goes too. */
  out: number;
  /** Capacitor Bank: updates of backup used up, updates of Surge left, and until the next Surge. */
  bankUsed: number;
  surge: number;
  surgeCool: number;
  /** Finished research: a bit for each of COMBAT.upgrades. */
  upgrades: number;
  /** 1 once their HQ fell while they fight on (MatchSetup.instant 0). */
  headless: number;
}

export interface Field extends FieldDef {
  max: number;
}

/** The owner of a tech building that is nobody's. */
export const NEUTRAL = -1;

/** How many a queue command is for: at least 1. */
function wholeCount(n: number | undefined): number {
  return n !== undefined && Number.isInteger(n) && n > 1 ? n : 1;
}

/** How far from its centre a defense picks targets (sub-tiles): range counts from its walls, as units' range to a building does. */
export function defenseReach(t: (typeof BUILDINGS)[number]): Fixed {
  return t.weapon < 0 ? 0 : WEAPONS[t.weapon]!.range + ((Math.max(t.w, t.h) * F.ONE) >> 1);
}

/** Whether a repair building can mend this unit: vehicles, mechs and harvesters, not people. */
export function isVehicle(type: number): boolean {
  return UNITS[type]!.look !== 'infantry';
}

/** Whether a building is placed by drawing a line: walls, and fence pylons. */
export function drawnInLines(type: number): boolean {
  const role = BUILDINGS[type]?.role;
  return role === 'wall' || role === 'fence';
}

/** Tiles from one to the next in such a line: pylons go as far apart as they link. */
export function lineStep(type: number): number {
  return BUILDINGS[type]!.role === 'fence' ? COMBAT.fence.linkTiles : 1;
}

/** Grid Surplus: how much faster powered defenses fire with `spare` power left over, in percent. */
export function gridSurplus(spare: number): number {
  const g = COMBAT.gridSurplus;
  return spare <= 0 ? 0 : Math.min(g.maxPercent, Math.trunc(spare / g.perPower) * g.ratePercent);
}

/** The computer's units this near a wall that others are breaking help with it (sub-tiles). */
const BREACH_TOGETHER = 10 * F.ONE;

/** Harvester steps. */
export const H_SEEK = 0;
export const H_TO_FIELD = 1;
export const H_LOAD = 2;
export const H_TO_REFINERY = 3;
export const H_UNLOAD = 4;
export const H_WAIT = 5;

/** Values per building in a snapshot. */
export const BUILDING_STRIDE = 33;
export const BS_TYPE = 0;
export const BS_OWNER = 1;
export const BS_TX = 2;
export const BS_TY = 3;
export const BS_STATE = 4;
/** Build progress, 0..1000. */
export const BS_PROGRESS = 5;
export const BS_HP = 6;
/** 1 while it goes up, 2 while it is being repaired, plus 4 when it moved on in the last update, plus 8 while paused, plus 16 while corroded, plus 32 while a pulse keeps it off. */
export const BS_WORKING = 7;
/**
 * Units in the queue, then up to QUEUE_GROUPS pairs of unit type (-1 when empty)
 * and how many of it wait, in the order they will be trained.
 */
export const BS_QUEUE_LEN = 8;
export const BS_QUEUE = 9;
export const QUEUE_GROUPS = 8;
/** Progress of the first unit in the queue, 0..1000. */
export const BS_QUEUE_PROGRESS = 25;
/** Rally point in sub-tiles, or -1. */
export const BS_RALLY_X = 26;
export const BS_RALLY_Y = 27;
/** A defense's gun facing (0..4095). */
export const BS_AIM = 28;
/** Soldiers inside (0 for the other side's). */
export const BS_INSIDE = 29;
/** A fence pylon's live fences: tiles to the next pylon east (low 3 bits) and south (next 3 bits). */
export const BS_LINK = 30;
/** The player's own research: the number of the upgrade plus 1 (0 for none), and how far it is, 0..1000. */
export const BS_RESEARCH = 31;
export const BS_RESEARCH_PROGRESS = 32;

/**
 * Values per player in a snapshot: faction, Scrap (whole), power made, power
 * used, then the results: units trained, lost and destroyed, buildings lost
 * and destroyed.
 */
export const PLAYER_STRIDE = 15;
export const PS_BUILT = 4;
export const PS_LOST = 5;
export const PS_KILLED = 6;
export const PS_BLOST = 7;
export const PS_BKILLED = 8;
/** 1 once the player's HQ fell in a match of more than two. */
export const PS_OUT = 9;
/** Capacitor Bank: updates of backup left, updates of Surge left, and until the next Surge. */
export const PS_BACKUP = 10;
export const PS_SURGE = 11;
export const PS_SURGE_COOL = 12;
/** Finished research, a bit each. */
export const PS_UPGRADES = 13;
/** Updates until the player's Capstone can strike, plus 1; 0 for a player without one. */
export const PS_STRIKE = 14;
/** Values per salvage field in a snapshot: x, y, radius (tiles), amount, max. */
export const FIELD_STRIDE = 5;

export const EV_BUILT = 4;
export const EV_REFUSED = 5;
export const EV_UNIT_READY = 6;
/** A building was sold: id, type, owner, Scrap back. */
export const EV_SOLD = 7;
/** A building was destroyed: id, type, owner. */
export const EV_BUILDING_LOST = 8;
/** One of the player's buildings was hit: id, type, x, y (sub-tiles, its centre). */
export const EV_BUILDING_HIT = 9;
/** The match is over: winner (0 or 1, or 2 when both sides fell together). */
export const EV_MATCH_OVER = 10;
/** A player's HQ fell in a match of more than two: player. */
export const EV_PLAYER_OUT = 13;
/** A player's HQ fell and they fight on: player. */
export const EV_HQ_LOST = 33;
// 14 and 15 are the world's.
/** [EV_RESEARCHED, upgrade, 0, player, 0, 0, 0] */
export const EV_RESEARCHED = 16;
/** [EV_SALVAGED, unit, wreck x, wreck y, player, Scrap, 0]: a Recovery Rig takes a wreck apart. */
export const EV_SALVAGED = 17;
/** [EV_OCCUPIED, building, type, player it belongs to now, player before, 0, 0]: an Engineer went into a tech building, or it is nobody's (NEUTRAL) again. */
export const EV_OCCUPIED = 21;
/** Lightning between two spots: a jump of chain lightning, or a shock from a fence: x, y, x, y (sub-tiles). (11 is the world's.) */
export const EV_ARC = 12;

/** No winner yet. */
export const WINNER_NONE = -1;
export const WINNER_DRAW = 2;

/** Base state in a save (see World.saveState). */
export interface BaseSave {
  arrays: Packed;
  players: Player[];
  buildings: Building[];
  fields: [number, number][];
}

const BASE_SKIP = new Set(['world', 'map', 'players', 'buildings', 'fields', 'place', 'setup', 'fence', 'bridges', 'pace']);

export class Base {
  readonly world: World;
  readonly map: MapDef;
  readonly players: Player[];
  readonly buildings: Building[] = [];
  readonly fields: Field[];
  readonly hState: Uint8Array;
  readonly cargo: Int32Array;
  readonly hField: Int32Array;
  readonly hRefinery: Int32Array;
  readonly idle: Int32Array;
  readonly place: PlaceWorld;
  readonly setup: MatchSetup;
  /** WINNER_NONE while the match goes on, then the winning side or WINNER_DRAW. */
  winner = WINNER_NONE;
  /** The scripted computer players, a value for each player: waves sent, update of the next wave, and where their army gathers. */
  readonly aiWaves: Int32Array;
  readonly aiNextWave: Int32Array;
  readonly aiGatherX: Int32Array;
  readonly aiGatherY: Int32Array;
  /** What the computer players remember (computer.ts). */
  readonly ai: Int32Array;
  /** Which sides have a live fence on each tile, one bit a side (rebuilt from the pylons' links). */
  readonly fence: Uint8Array;
  /** Capstone strikes under way (strikes.ts). */
  readonly strikes = new Int32Array(MAX_STRIKES * STRIKE_STRIDE);
  /** Supply crates on the map (crates.ts), and until which update each side sees where its enemies are. */
  readonly crates = new Int32Array(MAX_CRATES * CRATE_STRIDE);
  readonly scanUntil: Int32Array;
  /** Bridges that can be destroyed (bridges.ts), and their health: 0 once fallen. Empty in a match where they stand for ever. */
  readonly bridges: readonly Rect[];
  readonly bridgeHp: Int32Array;
  /** How many times faster bases work: 2 in a short game. */
  readonly pace: number;

  constructor(world: World, map: MapDef, factions: readonly number[], setup: MatchSetup) {
    this.world = world;
    this.map = map;
    this.setup = setup;
    const n = world.unitCount;
    this.hState = new Uint8Array(n);
    this.cargo = new Int32Array(n);
    this.hField = new Int32Array(n).fill(-1);
    this.hRefinery = new Int32Array(n).fill(-1);
    this.idle = new Int32Array(n);
    this.fence = new Uint8Array(world.map.width * world.map.height);
    const lab = setup.kind === 'lab';
    this.pace = setup.short ? 2 : 1;
    this.scanUntil = new Int32Array(world.sides);
    this.bridges = setup.bridges ? bridgesOf(map) : [];
    this.bridgeHp = new Int32Array(this.bridges.length).fill(BRIDGE_HP);
    this.aiWaves = new Int32Array(factions.length);
    this.aiNextWave = new Int32Array(factions.length);
    this.aiGatherX = new Int32Array(factions.length);
    this.aiGatherY = new Int32Array(factions.length);
    this.ai = new Int32Array(factions.length * AI_STRIDE);
    this.players = factions.map((faction) => ({
      faction,
      cScrap: lab ? 0 : (setup.credits ?? ECONOMY.startScrap) * 100,
      powerMade: 0,
      powerUsed: 0,
      built: 0,
      lost: 0,
      killed: 0,
      bLost: 0,
      bKilled: 0,
      out: 0,
      bankUsed: 0,
      surge: 0,
      surgeCool: 0,
      upgrades: 0,
      headless: 0,
    }));
    this.fields = map.fields.map((f) => ({ ...f, max: f.amount }));
    this.place = { width: map.width, height: map.height, noBuild: map.ground.noBuild, buildings: this.buildings, fields: this.fields, capstones: setup.capstones ?? 1, instant: setup.instant ?? 1, allies: setup.allyBuild ? world.sideOf : undefined };
    if (lab) {
      this.startLab();
      return;
    }

    // Each player starts with an HQ. Before 0.22.0 the computers also got a few finished buildings.
    for (let p = 0; p < factions.length; p++) {
      const fac = FACTIONS[factions[p]!]!;
      const [hx, hy] = this.start(p);
      this.addBuilding(fac.hq, p, hx, hy, B_DONE);
    }
    for (const t of map.tech) this.addBuilding(t.type, NEUTRAL, t.x, t.y, B_DONE);
    const { levels } = setup;
    for (let p = 0; p < factions.length; p++) {
      if (levels?.[p]) {
        this.setGather(p);
        this.aiNextWave[p] = LEVELS[levels[p]! - 1]!.firstWaveTicks;
      } else if (!levels && p > 0) this.startComputer(p);
    }
    this.mapChanged();
    this.updatePower();
    for (const b of this.buildings) {
      if (b.owner >= 1 && BUILDINGS[b.type]!.trains.length > 0) {
        b.rallyX = this.aiGatherX[b.owner]!;
        b.rallyY = this.aiGatherY[b.owner]!;
      }
    }
  }

  /**
   * Computer player p starts built up: power, a refinery with its harvester, a barracks,
   * a factory and one defense that fires at ground units.
   */
  private startComputer(p: number): void {
    const fac = FACTIONS[this.players[p]!.faction]!;
    const [ex, ey] = this.start(p);
    const roles: BuildingRole[] = ['power', 'refinery', 'barracks', 'power', 'factory', 'defense'];
    // A faction whose factory makes nothing that fights yet gets a second barracks.
    const makesFighters = BUILDINGS.some((b) => b.faction === fac.index && b.role === 'factory' && b.trains.some((u) => UNITS[u]!.weapon >= 0 && UNITS[u]!.requires.length === 0));
    if (!makesFighters) roles.push('barracks');
    for (const role of roles) {
      const t = BUILDINGS.find(
        (b) => b.faction === fac.index && b.role === role && (role !== 'defense' || (b.weapon >= 0 && WEAPONS[b.weapon]!.ground === 1)),
      );
      if (!t) continue;
      const spot = this.findSpot(p, t.index, ex, ey);
      if (!spot) continue;
      const id = this.addBuilding(t.index, p, spot[0], spot[1], B_DONE);
      if (role === 'refinery') this.mapChanged();
      if (role === 'refinery') this.spawnHarvester(id);
    }
    this.setGather(p);
    this.aiNextWave[p] = COMBAT.opponent.firstWaveTicks;
  }

  /** Where computer player p's army gathers: from its HQ toward the middle of the map. */
  private setGather(p: number): void {
    const { map } = this;
    const [ex, ey] = this.start(p);
    const hq = BUILDINGS[FACTIONS[this.players[p]!.faction]!.hq]!;
    const hx = F.fromInt(ex) + ((hq.w * F.ONE) >> 1);
    const hy = F.fromInt(ey) + ((hq.h * F.ONE) >> 1);
    const midX = F.fromInt(map.width >> 1);
    const midY = F.fromInt(map.height >> 1);
    const len = F.distance(hx, hy, midX, midY) || 1;
    const g = COMBAT.opponent.gatherTiles * F.ONE;
    this.aiGatherX[p] = hx + Math.trunc(((midX - hx) * g) / len);
    this.aiGatherY[p] = hy + Math.trunc(((midY - hy) * g) / len);
  }

  /** Battle lab: no bases; each side's army stands on its side of the middle, or where the map says. */
  private startLab(): void {
    const w = this.world;
    const map = this.map;
    const lab = map.lab;
    const midX = F.fromInt(lab ? (lab[0][0] + lab[1][0]) >> 1 : map.width >> 1);
    const midY = F.fromInt(lab ? (lab[0][1] + lab[1][1]) >> 1 : map.height >> 1);
    const gap = (COMBAT.lab.startGapTiles * F.ONE) >> 1;
    for (let p = 0; p < 2; p++) {
      const [hx, hy] = map.hq[p]!;
      const dx = F.fromInt(hx) - midX;
      const dy = F.fromInt(hy) - midY;
      const len = F.distance(0, 0, dx, dy) || 1;
      const cx = lab ? F.fromInt(lab[p]![0]) : midX + Math.trunc((dx * gap) / len);
      const cy = lab ? F.fromInt(lab[p]![1]) : midY + Math.trunc((dy * gap) / len);
      const list: number[] = [];
      for (const [type, count] of this.setup.armies[p]!) {
        const u = UNITS[type];
        if (!u || u.faction !== this.players[p]!.faction) continue;
        for (let k = 0; k < count && list.length < labCapOf(map); k++) list.push(type);
      }
      if (list.length === 0) continue;
      let cols = 1;
      while (cols * cols < list.length) cols++;
      const space = Math.max(...list.map((t) => UNITS[t]!.radius)) * 2 + 300;
      list.forEach((type, k) => {
        const col = k % cols;
        const row = Math.trunc(k / cols);
        const x = cx + ((2 * col - (cols - 1)) * space) / 2;
        const y = cy + ((2 * row - (cols - 1)) * space) / 2;
        const spot = w.snapToReachable(w.clampX(Math.trunc(x)), w.clampY(Math.trunc(y)));
        if (!spot) return;
        const u = w.addUnit(p, type, spot[0], spot[1]);
        if (u < 0) return;
        // Face the other side.
        w.hull[u] = A.atan2(midY - spot[1], midX - spot[0]);
        w.turret[u] = w.hull[u]!;
        this.players[p]!.built++;
        if (p === 1) w.guardSpot(u, spot[0], spot[1]);
      });
    }
  }

  /** A refinery's free harvester; it starts work at once. */
  private spawnHarvester(id: number): void {
    const w = this.world;
    const b = this.buildings[id]!;
    if (this.unitsOf(b.owner) >= this.unitCap) return;
    const fac = FACTIONS[this.players[b.owner]!.faction]!;
    const [dx, dy] = this.dock(id);
    const u = w.addUnit(b.owner, fac.harvester, dx, dy);
    if (u < 0) return;
    this.players[b.owner]!.built++;
    this.hRefinery[u] = id;
    this.startHarvest(u, -1);
    w.emit(EV_UNIT_READY, u, fac.harvester, b.owner, 0, 0, 0);
  }

  /** The update number as the computer's timetable reads it: a short game runs through it twice as fast. */
  get clock(): number {
    return this.world.tick * this.pace;
  }

  /** The most units each player can have: fewer in a match of more than four. */
  get unitCap(): number {
    return playerCapOf(this.players.length);
  }

  /** Living units of a side. */
  unitsOf(owner: number): number {
    const w = this.world;
    let n = 0;
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.team[i] === owner) n++;
    return n;
  }

  saveState(): BaseSave {
    return {
      arrays: pack(this, BASE_SKIP),
      players: this.players.map((p) => ({ ...p })),
      buildings: this.buildings.map((b) => ({ ...b, queue: [...b.queue] })),
      fields: this.fields.map((f) => [f.amount, f.max]),
    };
  }

  /** Puts a saved base back. The lists are refilled in place: placement reads them by reference. */
  loadState(s: BaseSave): void {
    const arrays = { ...s.arrays };
    // Saves from before 0.15.0 have one computer player, and a single number for each of these.
    for (const k of ['aiWaves', 'aiNextWave', 'aiGatherX', 'aiGatherY']) {
      const v = arrays[k];
      if (typeof v === 'number') arrays[k] = [0, v];
    }
    unpack(this, arrays);
    s.players.forEach((p, k) => Object.assign(this.players[k]!, p));
    this.buildings.length = 0;
    for (const b of s.buildings) this.buildings.push({ ...b, paused: b.paused ?? 0, ghostFor: b.ghostFor ?? 0, mOwner: b.mOwner ?? b.owner, link: b.link ?? 0, linkSeen: b.linkSeen ?? 0, corroded: b.corroded ?? 0, off: b.off ?? 0, research: b.research ?? 0, rSpent: b.rSpent ?? 0, charge: b.charge ?? 0, queue: [...b.queue] });
    s.fields.forEach(([amount, max], k) => {
      this.fields[k]!.amount = amount;
      this.fields[k]!.max = max;
    });
    sinkFallen(this);
    this.layFences();
  }

  /** Clears a unit slot's base state when a new unit takes it. */
  resetUnit(i: number): void {
    this.hState[i] = H_SEEK;
    this.cargo[i] = 0;
    this.hField[i] = -1;
    this.hRefinery[i] = -1;
    this.idle[i] = 0;
  }

  // ---- buildings ----------------------------------------------------------

  addBuilding(type: number, owner: number, tx: number, ty: number, state: number): number {
    const t = BUILDINGS[type]!;
    const id = this.buildings.length;
    const neutral = owner === NEUTRAL;
    this.buildings.push({
      type,
      owner,
      tx,
      ty,
      state,
      spent: state === B_DONE ? t.cost * 100 : 0,
      hp: t.hp,
      queue: [],
      qSpent: 0,
      rallyX: -1,
      rallyY: -1,
      repairing: 0,
      paused: 0,
      working: 0,
      repairRem: 0,
      target: -1,
      reload: 0,
      aim: 0,
      aiNext: 0,
      fought: this.world.tick,
      // Everybody knows from the start where the tech buildings are.
      seenBy: neutral ? (1 << this.world.sides) - 1 : 1 << this.sideOf(owner),
      ghostFor: 0,
      mState: neutral ? state : B_GONE,
      mProgress: neutral ? 1000 : 0,
      mHp: neutral ? t.hp : 0,
      mAim: 0,
      mOwner: owner,
      link: 0,
      linkSeen: 0,
      corroded: 0,
      off: 0,
      research: 0,
      rSpent: 0,
      charge: 0,
    });
    this.world.map.setFootprint(tx, ty, t.w, t.h, id);
    return id;
  }

  /** Nearest free spot to (x, y) where `owner` may place `type`, searching outward (for the opponent's start). */
  private findSpot(owner: number, type: number, x: number, y: number): [number, number] | null {
    const faction = this.players[owner]!.faction;
    for (let r = 1; r < 16; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = x + dx * 2;
          const ty = y + dy * 2;
          // Leave a lane between buildings.
          if (canPlace(this.place, owner, faction, type, tx, ty) !== PLACE_OK) continue;
          if (!this.lanesClear(type, tx, ty)) continue;
          return [tx, ty];
        }
      }
    }
    return null;
  }

  /** The top-left tile of the start player p has on the map. */
  start(p: number): readonly [number, number] {
    return this.map.hq[this.setup.starts?.[p] ?? p]!;
  }

  /** The top-left tile of player p's HQ at the start. */
  homeTile(p: number): readonly [number, number] {
    return this.start(p);
  }

  /** The middle of player p's HQ. */
  homeOf(p: number): [Fixed, Fixed] {
    const [x, y] = this.start(p);
    return [F.fromInt(x + 2), F.fromInt(y + 2)];
  }

  /** The middles of the enemy HQs that still stand. */
  enemyHomes(p: number): [Fixed, Fixed][] {
    return this.players.flatMap((q, k) => (this.world.foes(k, p) && !q.out ? [this.homeOf(k)] : []));
  }

  /** Computer player p starts a building of type `type` near tile (x, y). Returns whether there was room. */
  computerBuilds(p: number, type: number, x: number, y: number): boolean {
    const spot = this.findSpot(p, type, x, y);
    return !!spot && this.computerBuildsAt(p, type, spot);
  }

  computerBuildsAt(p: number, type: number, spot: readonly [number, number]): boolean {
    const id = this.addBuilding(type, p, spot[0], spot[1], B_RISING);
    if (BUILDINGS[type]!.trains.length > 0) {
      this.buildings[id]!.rallyX = this.aiGatherX[p]!;
      this.buildings[id]!.rallyY = this.aiGatherY[p]!;
    }
    this.mapChanged(p);
    return true;
  }

  /** The spot nearest tile (x, y), at most `far` tiles off, where player p may put a building of type `type` with a lane round it, or null. */
  spotToward(p: number, type: number, x: number, y: number, far: number): [number, number] | null {
    const t = BUILDINGS[type]!;
    const { faction } = this.players[p]!;
    const [x0, y0] = [x - (t.w >> 1), y - (t.h >> 1)];
    let best: [number, number] | null = null;
    let bestD = 0;
    // Only round what it has: nowhere else may it build.
    const reach = ECONOMY.formworkRadius + 4;
    const tried = new Set<number>();
    for (const b of this.buildings) {
      if (b.owner !== p || b.state === B_GONE) continue;
      for (let ty = b.ty - reach; ty <= b.ty + reach; ty++) {
        for (let tx = b.tx - reach; tx <= b.tx + reach; tx++) {
          const d = (tx - x0) * (tx - x0) + (ty - y0) * (ty - y0);
          if (d > far * far || (best && d >= bestD)) continue;
          const c = ty * this.map.width + tx;
          if (tried.has(c)) continue;
          tried.add(c);
          if (canPlace(this.place, p, faction, type, tx, ty) !== PLACE_OK || !this.lanesClear(type, tx, ty)) continue;
          best = [tx, ty];
          bestD = d;
        }
      }
    }
    return best;
  }

  private lanesClear(type: number, tx: number, ty: number): boolean {
    const t = BUILDINGS[type]!;
    const size = this.world.map.width;
    for (let y = ty - 1; y <= ty + t.h; y++) {
      for (let x = tx - 1; x <= tx + t.w; x++) {
        if (x < 0 || y < 0 || x >= size || y >= this.world.map.height) return false;
        if (this.world.map.building[y * size + x]! >= 0) return false;
      }
    }
    return true;
  }

  /** The side of a player; NEUTRAL has none (-1). */
  private sideOf(player: number): number {
    return this.world.sideOf[player] ?? -1;
  }

  /** What `side` last saw of the live fence from pylon b of another side. */
  private seenLink(b: Building, side: number): number {
    return Math.trunc(b.linkSeen / this.linkPlace(b, side)) % 64;
  }

  /** What a link of `side` counts for in `linkSeen`: 1, 64, 64 * 64 and so on. Seven other sides fill 42 bits, too many for shifts. */
  private linkPlace(b: Building, side: number): number {
    const { sides } = this.world;
    let place = 1;
    for (let k = (side - this.sideOf(b.owner) + sides) % sides; k > 1; k--) place *= 64;
    return place;
  }

  /** Player `owner`'s buildings (left out: anyone's) went up or came down: routes and reachable ground change. */
  mapChanged(owner = -1): void {
    const w = this.world;
    w.map.refresh();
    w.mapChanged();
    // The other side finds out when it sees it (see remember()).
    for (let side = 0; side < w.sides; side++) if (owner < 0 || this.sideOf(owner) === side || !w.fogOn) w.viewChanged(side);
  }

  /** Puts the buildings of a loaded save on the map. */
  drawMap(map: TileMap): void {
    map.blocked.set(map.rock);
    map.building.fill(-1);
    this.buildings.forEach((b, id) => {
      const t = BUILDINGS[b.type]!;
      if (b.state !== B_GONE) map.setFootprint(b.tx, b.ty, t.w, t.h, id);
    });
    if (!this.world.fogOn) this.shareFences();
    map.refresh();
  }

  /** Draws the buildings `side` knows of on its own map. */
  drawView(view: TileMap, side: number): void {
    view.blocked.set(view.rock);
    view.building.fill(-1);
    // Buildings that are gone come first, so what stands there now covers them.
    for (const gone of [true, false]) {
      this.buildings.forEach((b, id) => {
        if ((b.state === B_GONE) !== gone || !(((gone ? b.ghostFor : b.seenBy) >> side) & 1)) return;
        const t = BUILDINGS[b.type]!;
        view.setFootprint(b.tx, b.ty, t.w, t.h, id);
      });
    }
    // The other sides' live fences, as this side last saw them, keep its soldiers out.
    view.fence.fill(0);
    for (const b of this.buildings) if (this.sideOf(b.owner) !== side && b.linkSeen) this.eachFenceTile(b, this.seenLink(b, side), (c) => (view.fence[c] = 1));
    view.refresh();
  }

  // ---- live fences -------------------------------------------------------------

  /** Calls `each` with every tile between pylon b and the pylons it is linked to. */
  private eachFenceTile(b: Building, link: number, each: (cell: number) => void): void {
    const c = b.ty * this.world.map.width + b.tx;
    for (let k = 1; k < (link & 7); k++) each(c + k);
    for (let k = 1; k < link >> 3; k++) each(c + k * this.world.map.width);
  }

  /** Whether there is a live fence anywhere. */
  fenced = false;

  private layFences(): void {
    this.fence.fill(0);
    this.fenced = this.buildings.some((b) => b.link > 0);
    for (const b of this.buildings) if (b.link) this.eachFenceTile(b, b.link, (c) => (this.fence[c]! |= 1 << this.sideOf(b.owner)));
  }

  /**
   * Links finished pylons of a side that stand in a line, near enough, with open
   * ground between them. The fence is live while its side makes any power.
   */
  private updateFences(): void {
    const { width, building } = this.world.map;
    let changed = false;
    for (const b of this.buildings) {
      if (BUILDINGS[b.type]!.role !== 'fence') continue;
      const reach = (step: number, room: number): number => {
        for (let k = 1; k <= Math.min(COMBAT.fence.linkTiles, room); k++) {
          const c = b.ty * width + b.tx + k * step;
          const id = building[c]!;
          if (id >= 0) {
            const o = this.buildings[id]!;
            return o.owner === b.owner && o.state === B_DONE && BUILDINGS[o.type]!.role === 'fence' ? k : 0;
          }
          if (this.world.map.rock[c]) return 0;
        }
        return 0;
      };
      const live = b.state === B_DONE && this.players[b.owner]!.powerMade > 0;
      const link = live ? reach(1, width - 1 - b.tx) | (reach(width, this.world.map.height - 1 - b.ty) << 3) : 0;
      if (link === b.link) continue;
      b.link = link;
      changed = true;
      if (!this.world.fogOn) {
        b.linkSeen = 0;
        for (let k = 1; k < this.world.sides; k++) b.linkSeen = b.linkSeen * 64 + link;
      }
    }
    if (!changed) return;
    this.layFences();
    if (this.world.fogOn) return; // the other side finds out when it sees it
    this.shareFences();
    this.world.map.refresh();
    this.world.viewChanged(0);
  }

  /** Without fog both sides plan on the one map, so soldiers of both go round every fence. */
  private shareFences(): void {
    this.fence.forEach((bits, c) => (this.world.map.fence[c] = bits ? 1 : 0));
  }

  /** The other sides' live fences on a tile keep soldiers of `team` out. */
  fencedOff(cell: number, team: number): boolean {
    return (this.fence[cell]! & ~(1 << this.sideOf(team))) !== 0;
  }

  /** Every few updates, vehicles standing in or crossing an enemy fence get a shock. */
  shockCrossers(): void {
    const w = this.world;
    if (w.tick % COMBAT.fence.everyTicks !== 0) return;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.inside[i]! >= 0 || !isVehicle(w.utype[i]!) || w.flies(i)) continue;
      const by = this.fence[w.map.cellAt(w.x[i]!, w.y[i]!)]! & ~(1 << w.sideOf[w.team[i]!]!);
      if (!by) continue;
      const r = w.radius[i]!;
      w.emit(EV_ARC, w.x[i]! - r, w.y[i]!, w.x[i]! + r, w.y[i]!, 0, 0);
      w.hurtUnit(i, FENCE_SHOCK, 100, w.sideOf.findIndex((side) => (by >> side) & 1));
    }
  }

  updatePower(): void {
    for (const p of this.players) {
      p.powerMade = 0;
      p.powerUsed = 0;
    }
    for (const b of this.buildings) {
      if (b.state !== B_DONE || b.owner === NEUTRAL) continue;
      const power = BUILDINGS[b.type]!.power;
      const p = this.players[b.owner]!;
      if (power > 0 && b.off > this.world.tick) continue; // blacked out
      if (power > 0) p.powerMade += power;
      else p.powerUsed -= power;
    }
    this.updateFences();
  }

  lowPower(owner: number): boolean {
    const p = this.players[owner]!;
    return p.powerUsed > p.powerMade;
  }

  private hasBank(owner: number): boolean {
    return this.buildings.some((b) => b.owner === owner && b.state === B_DONE && BUILDINGS[b.type]!.role === 'bank');
  }

  /** Whether player `owner`'s Capacitor Bank carries its defenses through the power shortage. */
  private onBackup(owner: number): boolean {
    return this.players[owner]!.bankUsed < COMBAT.bank.backupTicks && this.lowPower(owner) && this.hasBank(owner);
  }

  /** Banks run down while power is short and fill up again after. */
  private updateBanks(): void {
    this.players.forEach((p, k) => {
      if (p.surge > 0) p.surge--;
      if (p.surgeCool > 0) p.surgeCool--;
      if (this.onBackup(k)) p.bankUsed++;
      else if (p.bankUsed > 0 && !this.lowPower(k) && this.world.tick % COMBAT.bank.refillTicks === 0) p.bankUsed--;
    });
  }

  /** Capacitor Bank `id` lets go of its charge: its owner's defenses fire faster for a while. */
  startSurge(id: number): void {
    const b = this.buildings[id];
    if (!b || b.state !== B_DONE || BUILDINGS[b.type]!.role !== 'bank') return;
    const p = this.players[b.owner]!;
    if (p.surgeCool > 0) return;
    p.surge = COMBAT.bank.surgeTicks;
    p.surgeCool = COMBAT.bank.cooldownTicks;
  }

  /** The player's Capstone `id` strikes at (x, y). */
  commandStrike(id: number, x: Fixed, y: Fixed): void {
    if (this.ownDone(id)) launchStrike(this, id, x, y);
  }

  /** How much faster side `owner`'s powered defenses fire thanks to spare power, in percent (Grid Surplus). */
  surplusPercent(owner: number): number {
    const p = this.players[owner]!;
    if (!FACTIONS[p.faction]!.gridSurplus) return 0;
    return gridSurplus(p.powerMade - p.powerUsed);
  }

  // ---- each update --------------------------------------------------------

  /** Runs before units move: building work, income and field regrowth. */
  update(): void {
    const tick = this.world.tick;
    if (tick % 15 === 0) this.checkVictory();
    if (this.setup.opponent && this.winner === WINNER_NONE) {
      if (this.setup.kind === 'lab') this.updateLabOpponent();
      // Not all in the same update, to spread the work.
      else if (this.setup.levels) {
        this.setup.levels.forEach((l, p) => {
          const level = LEVELS[l - 1];
          if (level && !this.players[p]!.out && (tick + 4 * p) % level.thinkTicks === 3) think(this, p, level);
        });
      } else for (let p = 1; p < this.players.length; p++) if (tick % 15 === (3 + 4 * p) % 15 && !this.players[p]!.out) this.updateComputer(p);
    }
    this.clearFallen();
    updateStrikes(this);
    if (this.setup.crates && this.winner === WINNER_NONE) updateCrates(this);
    // A blackout is over: the power plants run again.
    if (this.buildings.some((b) => b.off === tick && b.state === B_DONE && BUILDINGS[b.type]!.role === 'power')) this.updatePower();
    this.updateBanks();
    this.updateConstruction();
    this.updateProduction();
    this.updateResearch();
    if (tick % 15 === 7) {
      this.updateBays();
      this.updateDecon();
      this.updateVats();
    }
    if (tick % 15 === 3) this.maintainTurrets();
    if (tick % 15 === 5) this.updatePumpers();
    if (tick % 15 === 11) this.updateRigs();
    if (tick % 60 === 59) {
      const income = Math.trunc((ECONOMY.quarryIncomePerMinute * 100) / 15) * this.pace;
      for (const b of this.buildings) {
        if (b.state === B_DONE && BUILDINGS[b.type]!.role === 'quarry') this.players[b.owner]!.cScrap += income;
      }
    }
    if (tick % 15 === 14) {
      const more = this.derricks();
      this.fields.forEach((f, k) => (f.amount = Math.min(f.max, f.amount + ECONOMY.fieldRegrowPerSecond + more[k]!)));
      this.restTech();
    }
    // Harvesters left idle (after a move order, say) go back to work.
    const w = this.world;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || UNITS[w.utype[i]!]!.role !== 'harvester') continue;
      if (w.order[i] !== ORDER_IDLE || w.inside[i]! >= 0) {
        this.idle[i] = 0;
        continue;
      }
      if (++this.idle[i]! >= ECONOMY.harvesterResumeTicks) this.startHarvest(i, this.hField[i]!);
    }
  }

  /** Every site goes up by itself at its faction's build rate, paying as it goes. */
  private updateConstruction(): void {
    for (let id = 0; id < this.buildings.length; id++) {
      const b = this.buildings[id]!;
      b.working = 0;
      if (b.paused) continue;
      if (b.state === B_DONE && b.repairing) this.repair(b);
      if (b.state !== B_RISING) continue;
      const t = BUILDINGS[b.type]!;
      const p = this.players[b.owner]!;
      let rate = Math.trunc((ECONOMY.buildCScrapPerTick * FACTIONS[p.faction]!.buildRatePercent) / 100) * this.pace;
      if (this.lowPower(b.owner)) rate = Math.trunc((rate * ECONOMY.lowPowerPercent) / 100);
      const pay = Math.min(rate, t.cost * 100 - b.spent, p.cScrap);
      p.cScrap -= pay;
      b.spent += pay;
      b.working = pay > 0 ? 1 : 0;
      if (b.spent >= t.cost * 100) this.finish(id);
    }
  }

  /**
   * One update of repair on a finished building. A full repair from nothing costs
   * half the building's price (repairBasis for free buildings such as the HQ),
   * paid at repairRatePercent of the build rate, times the faction's repair speed.
   */
  private repair(b: Building): void {
    const t = BUILDINGS[b.type]!;
    const p = this.players[b.owner]!;
    const basis = (t.cost > 0 ? t.cost : ECONOMY.repairBasis) * 100;
    let rate = Math.trunc((ECONOMY.buildCScrapPerTick * ECONOMY.repairRatePercent * FACTIONS[p.faction]!.repairPercent) / 10_000);
    if (this.lowPower(b.owner)) rate = Math.trunc((rate * ECONOMY.lowPowerPercent) / 100);
    // What the rest of the repair costs, rounded up.
    const left = Math.trunc(((t.hp - b.hp) * basis + 2 * t.hp - 1) / (2 * t.hp));
    const pay = Math.min(rate, left, p.cScrap);
    p.cScrap -= pay;
    b.working = pay > 0 ? 1 : 0;
    b.repairRem += pay * 2 * t.hp;
    const gain = Math.trunc(b.repairRem / basis);
    b.repairRem -= gain * basis;
    b.hp = Math.min(t.hp, b.hp + gain);
    if (b.hp >= t.hp) {
      b.repairRem = 0;
      b.repairing = 0;
    }
  }

  /**
   * Once a second, repair buildings mend their side's vehicles near them, for
   * Scrap. Two of them don't mend the same vehicle faster. Below full power they
   * work at half speed; with no power at all, or no Scrap, they stop.
   */
  private updateBays(): void {
    const w = this.world;
    const bays = this.buildings.filter((b) => b.state === B_DONE && BUILDINGS[b.type]!.mends && b.owner !== NEUTRAL && this.powered(b));
    if (bays.length === 0) return;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || !isVehicle(w.utype[i]!)) continue;
      const u = UNITS[w.utype[i]!]!;
      const full = w.maxHp(i);
      if (w.hp[i]! >= full) continue;
      const inReach = bays.filter((b) => {
        const t = BUILDINGS[b.type]!;
        const cx = F.fromInt(b.tx) + ((t.w * F.ONE) >> 1);
        const cy = F.fromInt(b.ty) + ((t.h * F.ONE) >> 1);
        return b.owner === w.team[i] && F.distance(w.x[i]!, w.y[i]!, cx, cy) <= ECONOMY.bayRadius;
      });
      if (inReach.length === 0) continue;
      const p = this.players[w.team[i]!]!;
      let percent = Math.trunc((ECONOMY.bayTenthsPerSecond * FACTIONS[p.faction]!.vehicleRepairPercent) / 10);
      // A Tech Outpost makes its own power.
      if (this.lowPower(w.team[i]!) && inReach.every((b) => BUILDINGS[b.type]!.power < 0)) percent = Math.trunc((percent * ECONOMY.lowPowerPercent) / 100);
      const gain = Math.min(full - w.hp[i]!, Math.max(1, Math.trunc((full * percent) / 10_000)));
      // In hundredths of Scrap, rounded up.
      const pay = Math.trunc((gain * u.cost * ECONOMY.bayCostPercent + full - 1) / full);
      if (p.cScrap < pay) continue;
      p.cScrap -= pay;
      w.hp[i]! += gain;
    }
  }

  /** Once a second, powered Decon Bays wash Corrode off their side's units near them, and enemy gas off the ground. */
  private updateDecon(): void {
    const w = this.world;
    this.buildings.forEach((b, id) => {
      const t = BUILDINGS[b.type]!;
      if (b.state !== B_DONE || t.role !== 'repair' || !FACTIONS[t.faction]!.decon || this.players[b.owner]!.powerMade === 0) return;
      const [cx, cy] = this.middleOf(id);
      w.clearEnemyGas(b.owner, cx, cy, ECONOMY.bayRadius);
      for (let i = 0; i < w.unitCount; i++) {
        if (w.corroded[i]! > 0 && w.alive[i] && w.team[i] === b.owner && w.inside[i]! < 0 && F.distance(w.x[i]!, w.y[i]!, cx, cy) <= ECONOMY.bayRadius) w.corroded[i] = 0;
      }
    });
  }

  /** Whether a building has what power it needs to work at all. */
  private powered(b: Building): boolean {
    return BUILDINGS[b.type]!.power >= 0 || this.players[b.owner]!.powerMade > 0;
  }

  /** Once a second, powered Catalyst Vats and Tech Hospitals heal their player's soldiers near them. */
  private updateVats(): void {
    const w = this.world;
    this.buildings.forEach((b, id) => {
      const { heals } = BUILDINGS[b.type]!;
      if (!heals || b.state !== B_DONE || b.owner === NEUTRAL || !this.powered(b)) return;
      const [cx, cy] = this.middleOf(id);
      for (let i = 0; i < w.unitCount; i++) {
        if (!w.alive[i] || w.team[i] !== b.owner || w.inside[i]! >= 0 || isVehicle(w.utype[i]!)) continue;
        const full = w.maxHp(i);
        if (w.hp[i]! < full && F.distance(w.x[i]!, w.y[i]!, cx, cy) <= ECONOMY.bayRadius) w.hp[i] = Math.min(full, w.hp[i]! + Math.max(1, Math.trunc((full * heals) / 1000)));
      }
    });
  }

  /** Scrubber Towers with enough power clear enemy gas round them. */
  scrubGas(): void {
    this.buildings.forEach((b, id) => {
      const reach = BUILDINGS[b.type]!.scrubTiles;
      if (reach === 0 || b.state !== B_DONE || this.lowPower(b.owner)) return;
      const [cx, cy] = this.middleOf(id);
      this.world.clearEnemyGas(b.owner, cx, cy, reach * F.ONE);
    });
  }

  /** Once a second, Field Maintenance mends finished turrets of factions that have it, left alone for a while, for free. */
  private maintainTurrets(): void {
    for (const b of this.buildings) {
      const t = BUILDINGS[b.type]!;
      if (b.state !== B_DONE || t.weapon < 0 || b.hp >= t.hp || !FACTIONS[t.faction]!.fieldMaintenance) continue;
      if (this.world.tick - b.fought < COMBAT.maintenance.delayTicks) continue;
      b.hp = Math.min(t.hp, b.hp + Math.max(1, Math.trunc((t.hp * COMBAT.maintenance.tenthsPerSecond) / 1000)));
    }
  }

  // ---- fog of war ------------------------------------------------------------

  /** Adds what each building sees to the fog map (one bit a side). */
  revealFog(map: Uint8Array): void {
    for (const b of this.buildings) {
      if (b.state === B_GONE || b.owner === NEUTRAL) continue;
      const t = BUILDINGS[b.type]!;
      let r = b.state === B_DONE ? t.sight : COMBAT.fog.risingSight;
      // A minimap tower needs power to see far.
      if (t.role === 'radar' && this.lowPower(b.owner)) r = Math.min(r, COMBAT.fog.buildingSight);
      reveal(map, this.world.map.width, this.world.map.height, b.tx + (t.w >> 1), b.ty + (t.h >> 1), r, 1 << this.sideOf(b.owner));
    }
    for (let side = 0; side < this.scanUntil.length; side++) if (this.scanUntil[side]! > this.world.tick) this.scan(map, side);
  }

  /** A crate shows `side` where its enemies are: the ground round their buildings and units. */
  private scan(map: Uint8Array, side: number): void {
    const w = this.world;
    const see = (tx: number, ty: number): void => reveal(map, w.map.width, w.map.height, tx, ty, CRATES.scanTiles, 1 << side);
    for (const [id, b] of this.buildings.entries()) if (b.state !== B_GONE && b.owner >= 0 && this.sideOf(b.owner) !== side && !this.isBarrier(id)) see(b.tx + 1, b.ty + 1);
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.inside[i]! < 0 && this.sideOf(w.team[i]!) !== side) see(w.x[i]! >> F.FRACTION_BITS, w.y[i]! >> F.FRACTION_BITS);
  }

  /** Whether `side` sees any tile of the ground building `id` stands (or stood) on. */
  inSight(id: number, side: number): boolean {
    const b = this.buildings[id]!;
    if (this.sideOf(b.owner) === side || !this.world.fogOn) return true;
    const t = BUILDINGS[b.type]!;
    const size = this.world.map.width;
    for (let y = b.ty; y < b.ty + t.h; y++) {
      for (let x = b.tx; x < b.tx + t.w; x++) if ((this.world.fogNow[y * size + x]! >> side) & 1) return true;
    }
    return false;
  }

  /** Whether player `team`'s side has ever seen building `id`. */
  known(id: number, team: number): boolean {
    return !this.world.fogOn || ((this.buildings[id]!.seenBy >> this.sideOf(team)) & 1) === 1;
  }

  /** Whether the player's screen still shows enemy building `id`, seen earlier. */
  remembered(id: number): boolean {
    return this.buildings[id]!.mState !== B_GONE;
  }

  /** After sight was worked out: each side takes note of the enemy buildings it sees. */
  remember(): void {
    let news = 0; // one bit for each side that learned of a change
    this.buildings.forEach((b, id) => {
      if (b.state === B_GONE && b.mState === B_GONE && !b.ghostFor && !b.linkSeen) return;
      for (let side = 0; side < this.world.sides; side++) {
        if (side === this.sideOf(b.owner) || !this.inSight(id, side)) continue;
        const bit = 1 << side;
        if (b.state === B_GONE) {
          news |= b.ghostFor & bit;
          b.ghostFor &= ~bit;
        } else if (!(b.seenBy & bit)) {
          b.seenBy |= bit;
          news |= bit;
        }
        const seen = this.seenLink(b, side);
        if (seen !== b.link) {
          b.linkSeen += (b.link - seen) * this.linkPlace(b, side);
          news |= bit;
        }
        if (side === 0) this.note(b);
      }
    });
    for (let side = 0; side < this.world.sides; side++) if ((news >> side) & 1) this.world.viewChanged(side);
  }

  private note(b: Building): void {
    b.mState = b.state;
    b.mProgress = this.progressOf(b);
    b.mHp = b.hp;
    b.mAim = b.aim;
    b.mOwner = b.owner;
  }

  private progressOf(b: Building): number {
    const cost = BUILDINGS[b.type]!.cost * 100;
    return cost > 0 ? Math.trunc((b.spent * 1000) / cost) : 1000;
  }

  /** The nearest building of an enemy of `team` that it knows of within `range`, walls left out, or -1. */
  nearestKnownEnemy(team: number, x: Fixed, y: Fixed, range: number): number {
    return this.buildingInRange(team, x, y, range, true);
  }

  /** The middle of building `id` and half its longer side. */
  middle(id: number): [Fixed, Fixed, number] {
    const t = BUILDINGS[this.buildings[id]!.type]!;
    const [x, y] = this.middleOf(id);
    return [x, y, (Math.max(t.w, t.h) * F.ONE) >> 1];
  }

  // ---- garrisons ---------------------------------------------------------------

  /** The soldiers inside building `id`. */
  garrisonOf(id: number): number[] {
    const w = this.world;
    const out: number[] = [];
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.inside[i] === id) out.push(i);
    return out;
  }

  private commandGarrison(cmd: Command, units: number[]): void {
    const id = cmd.target ?? -1;
    if (this.ownDone(id) || (Number.isInteger(id) && this.isTech(id) && this.buildings[id]!.owner === NEUTRAL)) this.garrison(id, units);
  }

  /** The nearest of `units` (all of one player) that can go in head for building `id`, as many as there is room for. */
  garrison(id: number, units: readonly number[]): void {
    const w = this.world;
    const b = this.buildings[id]!;
    const goal = w.unitCount + id;
    let room = BUILDINGS[b.type]!.garrison - this.garrisonOf(id).length;
    const can = units.filter((u) => goesInto(w.utype[u]!, b.type));
    if (can.length === 0) return;
    const team = w.team[can[0]!];
    for (let i = 0; i < w.unitCount; i++) {
      if (w.alive[i] && w.team[i] === team && w.order[i] === ORDER_ENTER && w.orderTarget[i] === goal && !can.includes(i)) room--;
    }
    const far = (u: number): number => this.edgeDistance(w.x[u]!, w.y[u]!, id);
    can.sort((p, q) => far(p) - far(q) || p - q);
    for (const u of can.slice(0, Math.max(0, room))) {
      w.resetOrder(u);
      w.dug[u] = 0;
      w.order[u] = ORDER_ENTER;
      w.orderTarget[u] = goal;
    }
  }

  /** Who is in carrier c. */
  aboard(c: number): number[] {
    const w = this.world;
    const out: number[] = [];
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.inside[i] === ABOARD + c) out.push(i);
    return out;
  }

  /** The room unit u takes in carrier c: 0 when it can't be carried. */
  private roomFor(u: number, c: number): number {
    return u === c ? 0 : placesFor(this.world.utype[u]!, this.world.utype[c]!);
  }

  /** The places taken in carrier c. */
  private taken(c: number): number {
    return this.aboard(c).reduce((n, u) => n + this.roomFor(u, c), 0);
  }

  private commandBoard(cmd: Command, units: number[]): void {
    const w = this.world;
    const c = cmd.target ?? -1;
    if (Number.isInteger(c) && w.alive[c] && w.team[c] === 0 && w.inside[c]! < 0) this.board(c, units);
  }

  /** The nearest units among `units` that carrier c can take head for it, as many as there is room for. */
  board(c: number, units: readonly number[]): void {
    const w = this.world;
    let room = UNITS[w.utype[c]!]!.carries - this.taken(c);
    const can = units.filter((u) => this.roomFor(u, c) > 0);
    for (let i = 0; i < w.unitCount; i++) {
      if (w.alive[i] && w.order[i] === ORDER_ENTER && w.orderTarget[i] === c && !can.includes(i)) room -= this.roomFor(i, c);
    }
    const far = (u: number): number => F.distance(w.x[u]!, w.y[u]!, w.x[c]!, w.y[c]!);
    can.sort((p, q) => far(p) - far(q) || p - q);
    for (const u of can) {
      if (this.roomFor(u, c) > room) continue;
      room -= this.roomFor(u, c);
      w.resetOrder(u);
      w.dug[u] = 0;
      w.order[u] = ORDER_ENTER;
      w.orderTarget[u] = c;
    }
  }

  /** Drives a unit to the carrier it was told to climb into, and in. */
  private steerBoard(i: number, c: number): number {
    const w = this.world;
    if (!w.alive[c] || w.team[c] !== w.team[i] || w.inside[c]! >= 0 || this.taken(c) + this.roomFor(i, c) > UNITS[w.utype[c]!]!.carries) {
      w.resetOrder(i);
      return 0;
    }
    if (F.distance(w.x[i]!, w.y[i]!, w.x[c]!, w.y[c]!) <= w.radius[i]! + w.radius[c]! + COMBAT.carrier.boardReach) {
      w.resetOrder(i);
      w.inside[i] = ABOARD + c;
      return 0;
    }
    return w.driveToward(i, w.x[c]!, w.y[c]!, w.map.cellAt(w.x[c]!, w.y[c]!), true);
  }

  /**
   * Everyone in carrier c gets out round it; hurt when it was just destroyed (by
   * player `by`). An aircraft sets its load down on the nearest ground: with none
   * close by it keeps it, and shot down there, it takes its load with it.
   */
  getOut(c: number, by = -1): void {
    const w = this.world;
    const map = w.map;
    const load = this.aboard(c);
    if (load.length === 0) return;
    const wrecked = by >= 0;
    let [cx, cy] = [w.x[c]!, w.y[c]!];
    if (w.flies(c)) {
      const cls = w.classOf(load[0]!);
      const land = map.nearestIn(cls, -1, cx, cy, COMBAT.landingTiles);
      if (land < 0) {
        if (wrecked) for (const u of load) w.kill(u, by, -1);
        else if (w.team[c] === 0) w.emit(EV_REFUSED, PLACE_NO_LANDING, 0, 0, 0, 0, 0);
        return;
      }
      if (land !== map.cellAt(cx, cy)) [cx, cy] = [F.fromInt(land % map.width) + F.HALF, F.fromInt(Math.trunc(land / map.width)) + F.HALF];
    }
    load.forEach((u, k) => {
      const cls = w.classOf(u);
      w.inside[u] = -1;
      w.resetOrder(u);
      // Side by side in a ring round it, or where it stands when there is no room.
      const a = A.wrap(w.hull[c]! + A.HALF_TURN + (k - 2) * 640);
      const r = w.radius[c]! + w.radius[u]!;
      const x = w.clampX(cx + ((A.cos(a) * r) >> 10));
      const y = w.clampY(cy + ((A.sin(a) * r) >> 10));
      // A vehicle below a Sky Crane comes straight down.
      const fits = !(w.flies(c) && isVehicle(w.utype[u]!)) && map.region[cls]![map.cellAt(x, y)]! >= 0 && map.region[cls]![map.cellAt(x, y)] === map.region[cls]![map.cellAt(cx, cy)];
      w.x[u] = fits ? x : cx;
      w.y[u] = fits ? y : cy;
      if (wrecked) w.hp[u] = Math.max(1, Math.trunc((w.hp[u]! * COMBAT.carrier.wreckHpPercent) / 100));
    });
  }

  /** Drives a soldier to the building or carrier it was told to go into, and in. */
  steerEnter(i: number): number {
    const w = this.world;
    if (w.orderTarget[i]! < w.unitCount) return this.steerBoard(i, w.orderTarget[i]!);
    const id = w.orderTarget[i]! - w.unitCount;
    const b = this.buildings[id];
    // Somebody was quicker, or it is gone.
    if (!b || b.state !== B_DONE || this.garrisonOf(id).length >= BUILDINGS[b.type]!.garrison || (b.owner !== w.team[i] && !this.isTech(id))) {
      w.resetOrder(i);
      return 0;
    }
    return this.approach(i, id, () => {
      w.resetOrder(i);
      w.inside[i] = id;
      [w.x[i], w.y[i]] = this.middleOf(id);
      if (this.isTech(id)) this.changeHands(id, w.team[i]!);
    });
  }

  // ---- tech buildings and Engineers -------------------------------------------

  /** Whether building `id` is a tech building. */
  isTech(id: number): boolean {
    const b = this.buildings[id];
    return !!b && BUILDINGS[b.type]!.role === 'tech';
  }

  /** Tech building `id` belongs to player `owner` from now on, or to NEUTRAL. */
  private changeHands(id: number, owner: number, driven = 0): void {
    const b = this.buildings[id]!;
    const before = b.owner;
    b.owner = owner;
    b.repairing = 0;
    b.paused = 0;
    b.working = 0;
    b.repairRem = 0;
    b.fought = this.world.tick;
    // The player's side had it, has it, or sees it: it knows.
    if (this.sideOf(before) === 0 || this.sideOf(owner) === 0 || this.inSight(id, 0)) this.note(b);
    this.world.emit(EV_OCCUPIED, id, b.type, owner, before, driven, 0);
  }

  /** The Engineer in tech building `id` comes out, and it is nobody's again. */
  release(id: number, driven = 0): void {
    const b = this.buildings[id]!;
    if (b.owner === NEUTRAL) return;
    this.unload(id);
    this.changeHands(id, NEUTRAL, driven);
  }

  /** How much more Scrap a second grows back in each field: for every Tech Oil Derrick of a player whose harvesters work there. */
  private derricks(): number[] {
    const w = this.world;
    const gain = this.players.map(() => 0);
    for (const b of this.buildings) if (b.owner !== NEUTRAL && b.state === B_DONE) gain[b.owner]! += BUILDINGS[b.type]!.regrow;
    const more = this.fields.map(() => 0);
    if (gain.every((g) => g === 0)) return more;
    const counted = new Set<number>();
    for (let i = 0; i < w.unitCount; i++) {
      const p = w.team[i]!;
      const f = this.hField[i]!;
      if (!w.alive[i] || f < 0 || gain[p] === 0 || w.order[i] !== ORDER_HARVEST || counted.has(p * more.length + f)) continue;
      counted.add(p * more.length + f);
      more[f]! += gain[p]!;
    }
    return more;
  }

  /** Once a second, tech buildings that are nobody's mend themselves. */
  private restTech(): void {
    for (const b of this.buildings) {
      if (b.owner !== NEUTRAL) continue;
      const { hp } = BUILDINGS[b.type]!;
      b.hp = Math.min(hp, b.hp + Math.trunc((hp * TECH.restTenths) / 1000));
    }
  }

  /** Whether `team`'s Engineers can repair building `id`: finished, damaged and not an enemy's. */
  mendable(id: number, team: number): boolean {
    const b = this.buildings[id];
    return !!b && b.state === B_DONE && b.owner !== NEUTRAL && !this.world.foes(b.owner, team) && b.hp < BUILDINGS[b.type]!.hp;
  }

  /** The Engineers among `units` go and repair building `id`. */
  sendMenders(id: number, units: readonly number[]): void {
    const w = this.world;
    for (const u of units) {
      if (!UNITS[w.utype[u]!]!.engineer || !this.mendable(id, w.team[u]!)) continue;
      w.resetOrder(u);
      w.order[u] = ORDER_MEND;
      w.orderTarget[u] = w.unitCount + id;
    }
  }

  /** Drives an Engineer to the building it repairs, and keeps it there until that is whole. */
  steerMend(i: number): number {
    const w = this.world;
    const id = w.orderTarget[i]! - w.unitCount;
    if (!this.mendable(id, w.team[i]!)) {
      w.resetOrder(i);
      return 0;
    }
    return this.approach(i, id, () => {});
  }

  /** Everyone inside building `id` comes out beside it (or where it stood, once it is gone). */
  private unload(id: number): void {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const map = w.viewOf(b.owner);
    this.garrisonOf(id).forEach((u, k) => {
      w.inside[u] = -1;
      w.resetOrder(u);
      if (b.state === B_GONE) {
        // Four to a tile, over the ground it stood on.
        w.x[u] = F.fromInt(b.tx) + (F.HALF >> 1) + (k % (2 * t.w)) * F.HALF;
        w.y[u] = F.fromInt(b.ty) + (F.HALF >> 1) + (Math.trunc(k / (2 * t.w)) % (2 * t.h)) * F.HALF;
        return;
      }
      const [dx, dy] = this.dock(id);
      const area = map.areaRound(SMALL, b.tx, b.ty, t.w, t.h);
      const [x, y] = this.besideCell(id, dx, dy, SMALL, area, b.owner);
      // Side by side, so they don't stand in each other.
      const px = x + ((k % 4) * 2 - 3) * 260;
      const py = y + (k >> 2) * 520;
      const fits = map.region[SMALL]![w.map.cellAt(px, py)] === area;
      w.x[u] = fits ? px : x + (k % 2 === 0 ? -260 : 260);
      w.y[u] = fits ? py : y;
    });
  }

  /** Units train one at a time in each building's queue, paying as they go. */
  private updateProduction(): void {
    for (let id = 0; id < this.buildings.length; id++) {
      const b = this.buildings[id]!;
      if (b.state !== B_DONE || b.queue.length === 0) continue;
      const u = UNITS[b.queue[0]!]!;
      const p = this.players[b.owner]!;
      let rate = ECONOMY.buildCScrapPerTick * this.pace;
      if (!isVehicle(u.index)) rate = Math.trunc((rate * FACTIONS[p.faction]!.infantryRatePercent) / 100);
      if (this.lowPower(b.owner)) rate = Math.trunc((rate * ECONOMY.lowPowerPercent) / 100);
      const pay = Math.min(rate, u.cost * 100 - b.qSpent, p.cScrap);
      p.cScrap -= pay;
      b.qSpent += pay;
      // Ready: it rolls out unless the match is full, then it waits.
      if (b.qSpent >= u.cost * 100 && this.rollOut(id, u.index) >= 0) {
        b.queue.shift();
        b.qSpent = 0;
      }
    }
  }

  /** Research goes on like training: it is paid for as it goes, and slows down in a power shortage. */
  private updateResearch(): void {
    for (const b of this.buildings) {
      if (b.state !== B_DONE || !b.research) continue;
      const up = COMBAT.upgrades[b.research - 1]!;
      const p = this.players[b.owner]!;
      let rate = ECONOMY.buildCScrapPerTick * this.pace;
      if (this.lowPower(b.owner)) rate = Math.trunc((rate * ECONOMY.lowPowerPercent) / 100);
      const pay = Math.min(rate, up.cost * 100 - b.rSpent, p.cScrap);
      p.cScrap -= pay;
      b.rSpent += pay;
      if (b.rSpent < up.cost * 100) continue;
      this.finishResearch(b.owner, b.research - 1);
      b.research = 0;
      b.rSpent = 0;
    }
  }

  /** Player `owner` has upgrade `k` from now on; more HP counts for the vehicles there are too. */
  finishResearch(owner: number, k: number): void {
    const w = this.world;
    const mine: number[] = [];
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.team[i] === owner) mine.push(i);
    const before = mine.map((i) => w.maxHp(i));
    this.players[owner]!.upgrades |= 1 << k;
    mine.forEach((i, n) => {
      w.hp[i]! += w.maxHp(i) - before[n]!;
    });
    w.emit(EV_RESEARCHED, k, 0, owner, 0, 0, 0);
  }

  /** Building `b` of player `owner` may research upgrade `k`: nobody is at it, and it isn't done. */
  mayResearch(b: Building, k: number): boolean {
    const up = COMBAT.upgrades[k];
    if (!up || b.state !== B_DONE || BUILDINGS[b.type]!.id !== up.at || (this.players[b.owner]!.upgrades >> k) & 1) return false;
    return !this.buildings.some((o) => o !== b && o.owner === b.owner && o.state === B_DONE && o.research === k + 1);
  }

  private commandResearch(cmd: Command): void {
    const b = this.ownDone(cmd.target);
    const k = cmd.upgrade ?? -1;
    if (!b || !Number.isInteger(k) || (k >= 0 && !this.mayResearch(b, k))) return;
    if (b.research === k + 1) return;
    this.players[b.owner]!.cScrap += b.rSpent;
    b.rSpent = 0;
    b.research = k < 0 ? 0 : k + 1;
  }

  /**
   * Once a second, Concrete Pumpers with nothing to fire at, and Engineers standing still, patch
   * the nearest damaged building of their side, for free; an Engineer sent to one, only that one.
   */
  private updatePumpers(): void {
    const w = this.world;
    for (let i = 0; i < w.unitCount; i++) {
      const patch = UNITS[w.utype[i]!]!.patch;
      if (!patch || !w.alive[i] || w.inside[i]! >= 0 || w.off[i]! > w.tick || w.target[i]! >= 0) continue;
      const only = w.order[i] === ORDER_MEND ? w.orderTarget[i]! - w.unitCount : -1;
      if (UNITS[w.utype[i]!]!.engineer && !w.standing[i]) continue;
      let best = -1;
      let bestD = COMBAT.patchRadius + 1;
      this.buildings.forEach((_, id) => {
        if ((only >= 0 && id !== only) || !this.mendable(id, w.team[i]!)) return;
        const [px, py] = this.nearestPoint(id, w.x[i]!, w.y[i]!);
        const d = F.distance(px, py, w.x[i]!, w.y[i]!);
        if (d < bestD) [best, bestD] = [id, d];
      });
      if (best < 0) continue;
      const b = this.buildings[best]!;
      b.hp = Math.min(BUILDINGS[b.type]!.hp, b.hp + patch);
      const [mx, my] = this.middleOf(best);
      w.emit(EV_PATCH, i, w.x[i]!, w.y[i]!, mx, my, 0);
    }
  }

  /**
   * Once a second, Recovery Rigs mend their player's vehicles near them for free (two
   * don't mend one faster) and take the nearest wreck in reach apart for Scrap. An idle
   * one drives to a wreck it can see.
   */
  private updateRigs(): void {
    const w = this.world;
    const { radius, tenthsPerSecond, scrapPerSecond, seekRadius } = COMBAT.rig;
    const rigs: number[] = [];
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && UNITS[w.utype[i]!]!.rig && w.inside[i]! < 0 && w.off[i]! <= w.tick) rigs.push(i);
    if (rigs.length === 0) return;
    for (let j = 0; j < w.unitCount; j++) {
      if (!w.alive[j] || !isVehicle(w.utype[j]!) || w.inside[j]! >= 0) continue;
      const full = w.maxHp(j);
      if (w.hp[j]! >= full) continue;
      if (!rigs.some((i) => i !== j && w.team[i] === w.team[j] && F.distance(w.x[i]!, w.y[i]!, w.x[j]!, w.y[j]!) <= radius)) continue;
      w.hp[j] = Math.min(full, w.hp[j]! + Math.max(1, Math.trunc((full * tenthsPerSecond) / 1000)));
    }
    for (const i of rigs) {
      const p = w.team[i]!;
      let k = w.nearestWreck(p, w.x[i]!, w.y[i]!, radius);
      if (k >= 0) {
        const take = Math.min(scrapPerSecond, w.wrecks[k + 4]!);
        w.wrecks[k + 4]! -= take;
        // One being taken apart doesn't rot away.
        w.wrecks[k + 3] = Math.max(w.wrecks[k + 3]!, w.tick + 30);
        this.players[p]!.cScrap += take * 100;
        w.emit(EV_SALVAGED, i, w.wrecks[k]!, w.wrecks[k + 1]!, p, take, 0);
        continue;
      }
      if (w.order[i] !== ORDER_IDLE) continue;
      k = w.nearestWreck(p, w.x[i]!, w.y[i]!, seekRadius);
      if (k >= 0) w.moveUnit(i, w.wrecks[k]!, w.wrecks[k + 1]!);
    }
  }

  /** A new unit leaves building `id` by its exit and heads for the rally point. Returns it, or -1. */
  private rollOut(id: number, type: number): number {
    const w = this.world;
    const b = this.buildings[id]!;
    const [ex, ey] = this.dock(id);
    const cls = w.classOfType(type);
    const [cx, cy] = this.besideCell(id, ex, ey, cls, w.viewOf(b.owner).areaRound(cls, b.tx, b.ty, BUILDINGS[b.type]!.w, BUILDINGS[b.type]!.h), b.owner);
    if (this.unitsOf(b.owner) >= this.unitCap) return -1;
    const u = w.addUnit(b.owner, type, cx, cy);
    if (u < 0) return -1;
    this.players[b.owner]!.built++;
    if (UNITS[type]!.role === 'harvester') this.startHarvest(u, -1);
    else if (b.rallyX >= 0) w.moveUnit(u, b.rallyX, b.rallyY);
    w.emit(EV_UNIT_READY, u, type, b.owner, 0, 0, 0);
    return u;
  }

  /** Takes a building off the map (sold or destroyed). */
  private removeBuilding(id: number): void {
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    b.state = B_GONE;
    b.queue = [];
    b.qSpent = 0;
    b.repairing = 0;
    b.repairRem = 0;
    this.world.map.setFootprint(b.tx, b.ty, t.w, t.h, -1);
    // Soldiers inside step out unhurt.
    if (t.garrison > 0) this.unload(id);
    // The player saw it go: nothing is left to remember.
    if (this.sideOf(b.owner) !== 0 && this.inSight(id, 0)) b.mState = B_GONE;
    const saw: number[] = [];
    for (let side = 0; side < this.world.sides; side++) {
      const knew = side !== this.sideOf(b.owner) && this.world.fogOn && ((b.seenBy >> side) & 1) === 1;
      if (!knew) continue;
      if (this.inSight(id, side)) saw.push(side);
      else b.ghostFor |= 1 << side;
    }
    this.mapChanged(b.owner);
    for (const side of saw) this.world.viewChanged(side);
    this.updatePower();
  }

  // ---- combat ----------------------------------------------------------------

  /** Whether building `id` stands (finished or going up). */
  standing(id: number): boolean {
    const b = this.buildings[id];
    return !!b && b.state !== B_GONE;
  }

  /** Walls and fence pylons: in the way rather than worth attacking for themselves. */
  isBarrier(id: number): boolean {
    return this.isWall(id) || BUILDINGS[this.buildings[id]!.type]!.role === 'fence';
  }

  isWall(id: number): boolean {
    return BUILDINGS[this.buildings[id]!.type]!.role === 'wall';
  }

  /** Whether building `id` stands and belongs to an enemy of `team`. */
  targetable(id: number, team: number): boolean {
    const b = this.buildings[id];
    return !!b && this.world.foes(b.owner, team) && (b.state === B_RISING || b.state === B_DONE);
  }

  /** The point of building `id` nearest (x, y): (x, y) clamped to its footprint. */
  nearestPoint(id: number, x: Fixed, y: Fixed): [Fixed, Fixed] {
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const left = F.fromInt(b.tx);
    const top = F.fromInt(b.ty);
    const right = left + t.w * F.ONE - 1;
    const bottom = top + t.h * F.ONE - 1;
    return [x < left ? left : x > right ? right : x, y < top ? top : y > bottom ? bottom : y];
  }

  /**
   * Nearest enemy building of `team` within `range` of (x, y), measured to its
   * nearest point, or -1. With `any` false, only buildings that fire count.
   * Walls never count: they are obstacles, broken only by Force fire.
   */
  buildingInRange(team: number, x: Fixed, y: Fixed, range: number, any: boolean, reaches?: (x: Fixed, y: Fixed) => boolean): number {
    let best = -1;
    let bestD = 0;
    for (let id = 0; id < this.buildings.length; id++) {
      if (!this.targetable(id, team) || this.isWall(id) || !this.known(id, team)) continue;
      const t = BUILDINGS[this.buildings[id]!.type]!;
      if (!any && t.weapon < 0) continue;
      const [px, py] = this.nearestPoint(id, x, y);
      const d = F.distance(x, y, px, py);
      if (d > (reaches ? range + COMBAT.highGroundRange : range)) continue;
      if ((best < 0 || d < bestD) && (!reaches || reaches(px, py))) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  /** Defenses aim and fire. Below full power they fire at half rate; with no power at all, powered ones stop. */
  updateDefenses(): void {
    const w = this.world;
    const backup = this.players.map((_, k) => this.onBackup(k));
    for (let id = 0; id < this.buildings.length; id++) {
      const b = this.buildings[id]!;
      if (b.state !== B_DONE) continue;
      const t = BUILDINGS[b.type]!;
      if (t.weapon < 0) continue;
      const weapon = WEAPONS[t.weapon]!;
      const p = this.players[b.owner]!;
      const powered = t.power < 0;
      if ((powered && p.powerMade === 0 && !backup[b.owner]) || b.off > w.tick) {
        b.target = -1;
        continue;
      }
      if (b.reload > 0) b.reload--;
      const cx = F.fromInt(b.tx) + ((t.w * F.ONE) >> 1);
      const cy = F.fromInt(b.ty) + ((t.h * F.ONE) >> 1);
      let tgt = b.target;
      if (tgt >= 0) {
        if (!w.alive[tgt] || !w.foes(w.team[tgt]!, b.owner) || !w.sees(b.owner, w.x[tgt]!, w.y[tgt]!) || w.inside[tgt]! >= 0 || !w.buildingReaches(id, weapon, tgt)) tgt = -1;
      }
      if (tgt < 0 && (id + w.tick) % COMBAT.targetScanTicks === 0) {
        const extra = defenseReach(t) - weapon.range;
        tgt = weapon.minRange > 0 ? w.nearestFor(id, weapon, extra) : w.nearestInSights(b.owner, cx, cy, weapon, extra);
        if (tgt >= 0 && !w.buildingReaches(id, weapon, tgt)) tgt = -1;
      }
      b.target = tgt;
      if (tgt < 0) continue;
      const ax = A.atan2(w.y[tgt]! - cy, w.x[tgt]! - cx);
      b.aim = A.turnToward(b.aim, ax, 256);
      const off = A.diff(b.aim, ax);
      if (b.reload === 0 && off <= COMBAT.aimTolerance && off >= -COMBAT.aimTolerance) {
        const out = (Math.min(t.w, t.h) * F.ONE) >> 1;
        const sx = cx + ((A.cos(b.aim) * out) >> 10);
        const sy = cy + ((A.sin(b.aim) * out) >> 10);
        w.launch(sx, sy, w.x[tgt]!, w.y[tgt]!, tgt, weapon, b.owner, 0, -1 - id);
        b.fought = w.tick;
        const surge = p.surge > 0 ? COMBAT.bank.surgePercent : 0;
        const slowed = powered && this.lowPower(b.owner) && !backup[b.owner];
        b.reload = Math.trunc((weapon.reload * (slowed ? 200 : 100)) / (100 + surge + (powered ? this.surplusPercent(b.owner) : 0)));
      }
    }
  }

  /** Defenses of player `by`'s enemies within `radius` of (x, y) go off until update `until`. */
  switchOff(by: number, x: Fixed, y: Fixed, radius: number, until: number): void {
    this.buildings.forEach((b, id) => {
      if (b.state !== B_DONE || BUILDINGS[b.type]!.role !== 'defense' || !this.world.foes(by, b.owner)) return;
      const [px, py] = this.nearestPoint(id, x, y);
      if (F.distance(px, py, x, y) <= radius) b.off = until;
    });
  }

  /** A force-fired shot landed at (x, y): it damages the building there, whoever owns it. */
  hitAt(x: Fixed, y: Fixed, weapon: Weapon, by: number, percent = 100, source = -1): void {
    const w = this.world;
    const id = w.map.building[w.map.cellAt(x, y)]!;
    if (id >= 0) this.hurtBuilding(id, weapon, percent, by, source);
    else if (this.bridges.length > 0) hitBridge(this, x, y, weapon, by, percent);
  }

  /** Building `id` takes `percent` of a weapon's damage, as structure armor allows; `by` is the side that fired. */
  hurtBuilding(id: number, weapon: Weapon, percent: number, by: number, source = -1): void {
    const w = this.world;
    const b = this.buildings[id];
    if (!b || (b.state !== B_RISING && b.state !== B_DONE) || b.owner === NEUTRAL) return;
    const p = World.hitPercent(weapon, ARMOR_STRUCTURE);
    if (p <= 0) return;
    let dmg = Math.max(1, Math.trunc((weapon.damage * p * percent) / 10000));
    if (b.corroded > w.tick) dmg = Math.trunc((dmg * COMBAT.corrode.percent) / 100);
    if (weapon.corrode) b.corroded = w.tick + COMBAT.corrode.ticks;
    b.hp -= dmg;
    b.fought = w.tick;
    const t = BUILDINGS[b.type]!;
    if (weapon.garrisonPercent > 0 && t.garrison > 0 && t.role !== 'tech') {
      // Sprays get in: one of the soldiers inside is hit too.
      const [first] = this.garrisonOf(id);
      if (first !== undefined) w.hurtUnit(first, weapon, Math.trunc((percent * weapon.garrisonPercent) / 100), by, source);
    }
    this.afterHit(id, by, source);
  }

  /** Building `id` takes a Capstone's damage, whatever it is made of. */
  strikeBuilding(id: number, dmg: number, by: number): void {
    const b = this.buildings[id]!;
    if ((b.state !== B_RISING && b.state !== B_DONE) || b.owner === NEUTRAL) return;
    const t = BUILDINGS[b.type]!;
    if (t.role === 'hq') dmg = Math.min(dmg, Math.trunc((t.hp * COMBAT.strikes.hqPercent) / 100));
    b.hp -= b.corroded > this.world.tick ? Math.trunc((dmg * COMBAT.corrode.percent) / 100) : dmg;
    b.fought = this.world.tick;
    this.afterHit(id, by, -1);
  }

  /** Building `id` has just lost HP to side `by`: it may be gone. */
  private afterHit(id: number, by: number, source: number): void {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    if (b.hp <= 0 && t.role === 'tech') {
      // It can't be destroyed: whoever is inside is driven out.
      b.hp = Math.trunc((t.hp * TECH.holdPercent) / 100);
      this.release(id, 1);
    } else if (b.hp <= 0) {
      b.hp = 0;
      this.removeBuilding(id);
      this.players[b.owner]!.bLost++;
      if (w.foes(by, b.owner)) {
        this.players[by]!.bKilled++;
        w.credit(source, by, t.cost);
      }
      w.emit(EV_BUILDING_LOST, id, b.type, b.owner, 0, 0, 0);
    } else if (b.owner === 0) {
      w.emit(EV_BUILDING_HIT, id, b.type, F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty) + ((t.h * F.ONE) >> 1), 0, 0);
    }
  }

  /** Unit i was destroyed by side `by`. */
  unitLost(i: number, by: number): void {
    const owner = this.world.team[i]!;
    this.players[owner]!.lost++;
    if (this.world.foes(by, owner)) this.players[by]!.killed++;
  }

  /**
   * A player whose HQ is gone is out, whatever else they have left (with `instant` 0, once
   * all their buildings but walls are gone); in the Battle lab, a player with no units left. The last side with a player standing wins, and
   * the match is over for the player once their side is out. Checked once a second.
   */
  private checkVictory(): void {
    if (this.winner !== WINNER_NONE) return;
    const w = this.world;
    const standing = this.players.map(() => false);
    if (this.setup.kind === 'lab') {
      for (let i = 0; i < w.unitCount; i++) if (w.alive[i]) standing[w.team[i]!] = true;
    } else {
      const instant = this.setup.instant !== 0;
      const hqs = this.players.map(() => false);
      for (const [id, b] of this.buildings.entries()) {
        const { role } = BUILDINGS[b.type]!;
        if (b.state === B_DONE && role === 'hq') hqs[b.owner] = true;
        // What nobody owns by building it, and what is only in the way, doesn't keep a player in the match.
        else if (!instant && b.owner >= 0 && b.state !== B_GONE && !this.isBarrier(id) && role !== 'tech') standing[b.owner] = true;
      }
      hqs.forEach((hq, p) => {
        if (hq) standing[p] = true;
        else if (standing[p] && !this.players[p]!.headless) this.loseHq(p);
      });
    }
    const left = new Set<number>();
    standing.forEach((up, p) => {
      if (up) left.add(this.sideOf(p));
      else if (this.players.length > 2 && !this.players[p]!.out) {
        this.players[p]!.out = 1;
        w.emit(EV_PLAYER_OUT, p, 0, 0, 0, 0, 0);
      }
    });
    if (left.has(0) && left.size > 1) return;
    this.winner = left.has(0) ? 0 : left.size > 0 ? 1 : WINNER_DRAW;
    w.emit(EV_MATCH_OVER, this.winner, 0, 0, 0, 0, 0);
  }

  /** Player p's HQ fell and they fight on. From now on everybody knows where the rest of their base is, so that nobody has to look for the last building. */
  private loseHq(p: number): void {
    const w = this.world;
    this.players[p]!.headless = 1;
    w.emit(EV_HQ_LOST, p, 0, 0, 0, 0, 0);
    if (!w.fogOn) return;
    for (const b of this.buildings) {
      if (b.owner !== p || b.state === B_GONE) continue;
      b.seenBy = (1 << w.sides) - 1;
      if (this.sideOf(p) !== 0) this.note(b);
    }
    for (let side = 0; side < w.sides; side++) if (side !== this.sideOf(p)) w.viewChanged(side);
  }

  /** What a player who is out had left goes too, a few buildings and units each update. */
  private clearFallen(): void {
    const w = this.world;
    this.players.forEach((p, owner) => {
      if (!p.out) return;
      let n = COMBAT.fall.buildingsPerTick;
      for (let id = 0; id < this.buildings.length && n > 0; id++) {
        const b = this.buildings[id]!;
        if (b.owner !== owner || b.state === B_GONE) continue;
        if (this.isTech(id)) {
          this.release(id);
          continue;
        }
        this.removeBuilding(id);
        p.bLost++;
        w.emit(EV_BUILDING_LOST, id, b.type, owner, 0, 0, 0);
        n--;
      }
      n = COMBAT.fall.unitsPerTick;
      for (let i = 0; i < w.unitCount && n > 0; i++) {
        if (!w.alive[i] || w.team[i] !== owner) continue;
        w.kill(i, owner, -1);
        n--;
      }
    });
  }

  // ---- the scripted opponent (a stand-in until Phase 5) -------------------------

  /** Computer player p's factory makes harvesters until there are enough of them. */
  private moreHarvesters(p: number): void {
    const w = this.world;
    const { harvester } = FACTIONS[this.players[p]!.faction]!;
    const makers = this.buildings.filter((b) => b.owner === p && b.state === B_DONE && BUILDINGS[b.type]!.trains.includes(harvester));
    if (makers.length === 0 || makers.some((b) => b.queue.includes(harvester))) return;
    let have = 0;
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.team[i] === p && w.utype[i] === harvester) have++;
    // Behind the one being made, whose Scrap is partly paid.
    if (have < COMBAT.opponent.harvesters) makers[0]!.queue.splice(1, 0, harvester);
  }

  /** Computer player p puts up anti-air defenses, one at a time, once it sees enemy aircraft: one for every two, up to a few. */
  private guardSky(p: number): void {
    const w = this.world;
    let seen = 0;
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.flies(i) && w.foes(w.team[i]!, p) && w.sees(p, w.x[i]!, w.y[i]!)) seen++;
    if (seen === 0) return;
    const { faction } = this.players[p]!;
    const t = BUILDINGS.find((b) => b.faction === faction && b.role === 'defense' && b.weapon >= 0 && WEAPONS[b.weapon]!.air === 1 && WEAPONS[b.weapon]!.ground === 0)!;
    if (this.buildings.some((b) => b.owner === p && b.state === B_RISING) || lockReason(this.place, p, faction, t.index) !== PLACE_OK) return;
    const have = this.buildings.filter((b) => b.owner === p && b.type === t.index && b.state === B_DONE).length;
    if (have >= Math.min(COMBAT.opponent.antiAir, (seen + 1) >> 1)) return;
    const [hx, hy] = this.start(p);
    const spot = this.findSpot(p, t.index, hx, hy);
    if (!spot) return;
    this.addBuilding(t.index, p, spot[0], spot[1], B_RISING);
    this.mapChanged(p);
  }

  /** Computer player p puts up its minimap tower, then its Tier 2 lab, later its Tier 3 lab, and then its Capstone, one at a time, with a power plant first where they need it. */
  private techUp(p: number): void {
    const own = this.buildings.filter((b) => b.owner === p && b.state !== B_GONE);
    if (own.some((b) => b.state === B_RISING)) return;
    const { faction, powerMade, powerUsed } = this.players[p]!;
    const next = BUILDINGS.find(
      (t) => t.faction === faction && (t.role === 'radar' || (t.role === 'lab' && (t.tier === 2 || this.world.tick >= COMBAT.opponent.topTicks)) || (t.role === 'capstone' && this.world.tick >= COMBAT.opponent.capstoneTicks)) && !own.some((b) => b.type === t.index) && lockReason(this.place, p, faction, t.index) === PLACE_OK,
    );
    if (!next) return;
    const plant = BUILDINGS.find((t) => t.faction === faction && t.role === 'power')!;
    const t = powerMade < powerUsed - next.power ? plant : next;
    const [hx, hy] = this.start(p);
    const spot = this.findSpot(p, t.index, hx, hy);
    if (!spot) return;
    this.addBuilding(t.index, p, spot[0], spot[1], B_RISING);
    this.mapChanged(p);
  }

  /**
   * Computer player `p` keeps its barracks and factory busy with a fixed mix of its
   * faction's fighting units, gathers them in front of its base, and sends them
   * at the nearest enemy base in waves that grow each time. It repairs damaged buildings,
   * and puts up a Tier 2 lab after a while, but rebuilds nothing else.
   */
  private updateComputer(p: number): void {
    const w = this.world;
    const gatherX = this.aiGatherX[p]!;
    const gatherY = this.aiGatherY[p]!;
    // While its Capstone goes up its factories wait, or there would never be Scrap enough.
    const saving = this.buildings.some((b) => b.owner === p && b.state === B_RISING && BUILDINGS[b.type]!.strike);
    for (const b of this.buildings) {
      if (b.owner === p && b.state === B_DONE && b.hp < BUILDINGS[b.type]!.hp) b.repairing = 1;
      if (b.owner !== p || b.state !== B_DONE || b.queue.length > 0 || (saving && BUILDINGS[b.type]!.role === 'factory')) continue;
      const fighters = BUILDINGS[b.type]!.trains.filter((u) => UNITS[u]!.weapon >= 0 && unitNeeds(this, p, u) < 0);
      if (fighters.length === 0) continue;
      // The first unit listed three times as often as each of the others.
      const mix = [fighters[0]!, fighters[0]!, fighters[0]!, ...fighters.slice(1)];
      b.queue.push(mix[b.aiNext % mix.length]!);
      b.aiNext++;
    }
    this.guardSky(p);
    if (w.tick >= COMBAT.opponent.techTicks) this.techUp(p);
    const shop = this.buildings.find((b) => b.owner === p && b.state === B_DONE && !b.research && COMBAT.upgrades.some((_, k) => this.mayResearch(b, k)));
    if (shop) shop.research = 1 + COMBAT.upgrades.findIndex((_, k) => this.mayResearch(shop, k));
    if (w.tick >= COMBAT.opponent.harvesterTicks) this.moreHarvesters(p);
    this.buildings.forEach((b, id) => {
      if (b.owner !== p || b.state !== B_DONE || b.charge < FULL_CHARGE) return;
      const at = bestStrike(this, p, BUILDINGS[b.type]!.strike!);
      if (at) launchStrike(this, id, ...at);
    });
    const goal = this.computerTarget(p, gatherX, gatherY);
    const at = goal >= 0 ? this.middleOf(goal) : null;
    const ready = this.march(p, gatherX, gatherY, goal, false);
    if (!at) return;
    if (this.players.length > 2 && w.tick >= COMBAT.opponent.allOutTicks) {
      // Late in a match of four: everyone goes, as soon as they are trained, so that matches end.
      if (ready.length > 0) w.attackMove(ready, at[0], at[1]);
      return;
    }
    if (w.tick < this.aiNextWave[p]!) return;
    const size = COMBAT.opponent.waveBase + COMBAT.opponent.waveGrowth * this.aiWaves[p]!;
    const wave = ready.slice(0, size);
    if (wave.length === 0) return;
    w.attackMove(wave, at[0], at[1]);
    this.aiWaves[p]!++;
    this.aiNextWave[p] = w.tick + COMBAT.opponent.waveTicks;
  }

  /**
   * Looks after computer player p's fighting units, wherever they are: some break a wall in
   * their way, those done with a fight go on to building `goal`, and those at home round
   * (gatherX, gatherY) stand guard. Returns the ones at home, ready to be sent. With
   * `homeFirst`, units that stand about nearer to home than to the goal come back.
   */
  march(p: number, gatherX: Fixed, gatherY: Fixed, goal: number, homeFirst: boolean): number[] {
    const w = this.world;
    const at = goal >= 0 ? this.middleOf(goal) : null;
    const back: number[] = [];
    const on: number[] = [];
    let breach = -1; // units near each other break the same wall
    const ready: number[] = [];
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.team[i] !== p || w.inside[i]! >= 0 || UNITS[w.utype[i]!]!.weapon < 0) continue;
      const o = w.order[i]!;
      if (o === ORDER_ATTACK || o === ORDER_ENTER) continue;
      if (o === ORDER_FORCE_FIRE) {
        // Breaking a wall: enemies who come near go first.
        if (at && w.enemyInRange(i)) w.attackMove([i], at[0], at[1]);
        continue;
      }
      const home = F.distance(w.x[i]!, w.y[i]!, gatherX, gatherY) <= COMBAT.opponent.gatherTiles * 2 * F.ONE;
      if (!home && goal >= 0 && w.standing[i] && w.idleGun(i)) {
        // Standing about with nothing in range: walled off? Then force fire at the wall.
        const t = w.target[i]! - w.unitCount;
        const aim = t >= 0 && this.targetable(t, p) ? t : this.computerTarget(p, w.x[i]!, w.y[i]!);
        const wall = this.wallInTheWay(i, aim);
        if (wall >= 0) {
          if (breach < 0 || !this.wallNear(i, breach)) breach = wall;
          w.forceFireAt(i, breach);
          continue;
        }
      }
      if (o === ORDER_ATTACK_MOVE) continue;
      if (!home) {
        if (o !== ORDER_IDLE && o !== ORDER_GUARD) continue;
        if (homeFirst && (!at || F.distance(w.x[i]!, w.y[i]!, gatherX, gatherY) < F.distance(w.x[i]!, w.y[i]!, at[0], at[1]))) back.push(i);
        // Back from a wave with nothing left to fight: on to the next building.
        else if (at) on.push(i);
        continue;
      }
      if (o === ORDER_IDLE) w.guardSpot(i, w.x[i]!, w.y[i]!);
      ready.push(i);
    }
    if (at) w.attackMove(on, at[0], at[1]);
    w.attackMove(back, gatherX, gatherY);
    return ready;
  }

  /** The enemy building nearest (x, y) that computer player `p` has seen, walls left out, or -1. It always knows where the HQs are: the start spots are on the map. */
  computerTarget(p: number, x: Fixed, y: Fixed): number {
    let best = -1;
    let bestD = 0;
    for (let id = 0; id < this.buildings.length; id++) {
      if (!this.targetable(id, p) || this.isBarrier(id) || this.isTech(id)) continue;
      if (!this.known(id, p) && BUILDINGS[this.buildings[id]!.type]!.role !== 'hq') continue;
      const [cx, cy] = this.middleOf(id);
      let d = F.distance(x, y, cx, cy);
      // With a bridge down, what its army can't get to comes last.
      if (this.world.map.split && !this.joined(p, x, y, cx, cy)) d += 1000 * F.ONE;
      if (best < 0 || d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  /** Whether vehicles can drive from one spot to the other, as player p knows the map. */
  private joined(p: number, x0: Fixed, y0: Fixed, x1: Fixed, y1: Fixed): boolean {
    const map = this.world.viewOf(p);
    const at = (x: Fixed, y: Fixed): number => {
      const c = map.nearestIn(WIDE, -1, x, y, 6);
      return c < 0 ? -1 : map.region[WIDE][c]!;
    };
    return at(x0, y0) === at(x1, y1);
  }

  middleOf(id: number): [Fixed, Fixed] {
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    return [F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty) + ((t.h * F.ONE) >> 1)];
  }

  /**
   * The wall the computer's unit i should break to get at building `goal`, or -1
   * when it can already reach a spot to fire at it from. The wall nearest to both
   * the building and the closest spot the unit can reach, so each one broken
   * brings it nearer.
   */
  private wallInTheWay(i: number, goal: number): number {
    const w = this.world;
    const p = w.team[i]!;
    const u = UNITS[w.utype[i]!]!;
    const cls = w.classOf(i);
    const [sx, sy] = this.besideCell(goal, w.x[i]!, w.y[i]!, cls, w.areaOf(i), p);
    if (this.edgeDistance(sx, sy, goal) <= (WEAPONS[u.weapon]!.range * 7) >> 3) return -1;
    let best = -1;
    let bestD = 0;
    for (let id = 0; id < this.buildings.length; id++) {
      if (!this.targetable(id, p) || !this.isBarrier(id) || !this.known(id, p)) continue;
      const [cx, cy] = this.middleOf(id);
      const d = F.distance(sx, sy, cx, cy) + this.edgeDistance(cx, cy, goal);
      if (best < 0 || d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  private wallNear(i: number, id: number): boolean {
    return this.edgeDistance(this.world.x[i]!, this.world.y[i]!, id) <= BREACH_TOGETHER;
  }

  /** Battle lab: after a short wait, side 1's idle units attack toward the player's army. */
  private updateLabOpponent(): void {
    const w = this.world;
    if (w.tick < COMBAT.lab.attackDelayTicks || (w.tick - COMBAT.lab.attackDelayTicks) % 30 !== 0) return;
    let cx = 0;
    let cy = 0;
    let n = 0;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.team[i] !== 0 || w.inside[i]! >= 0 || !w.sees(1, w.x[i]!, w.y[i]!)) continue;
      cx += w.x[i]!;
      cy += w.y[i]!;
      n++;
    }
    if (n === 0) {
      // Nobody in sight (fog): search the player's start, the middle, the other corners and its own start in turn.
      const { width, height } = this.map;
      const [px, py] = this.map.hq[0];
      const at = [[px, py], [width >> 1, height >> 1], [px, height - 1 - py], [width - 1 - px, py], [width - 1 - px, height - 1 - py]][Math.trunc(w.tick / 600) % 5]!;
      cx = F.fromInt(at[0]!);
      cy = F.fromInt(at[1]!);
      n = 1;
    }
    const idle: number[] = [];
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.team[i] !== 1 || UNITS[w.utype[i]!]!.weapon < 0) continue;
      const o = w.order[i]!;
      if (o === ORDER_IDLE || (o === ORDER_GUARD && w.target[i]! < 0)) idle.push(i);
    }
    w.attackMove(idle, Math.trunc(cx / n), Math.trunc(cy / n));
  }

  private finish(id: number): void {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    b.state = B_DONE;
    b.hp = t.hp;
    this.updatePower();
    w.emit(EV_BUILT, id, b.type, b.owner, 0, 0, 0);
    // A refinery comes with a harvester.
    if (t.role === 'refinery') this.spawnHarvester(id);
    if (t.strike) w.emit(EV_STRIKE, b.type, 0, 0, b.owner, STRIKE_CHARGING, id);
  }

  /** The spot just below the middle of a building's bottom edge, where harvesters unload. */
  private dock(id: number): [Fixed, Fixed] {
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    return [F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty + t.h) + F.HALF];
  }

  // ---- commands -------------------------------------------------------------

  /** Match commands for the player (owner 0). `units` are the player's living units, in ID order. */
  command(cmd: Command, units: number[]): void {
    const w = this.world;
    switch (cmd.kind) {
      case CMD_HARVEST: {
        const f = cmd.target ?? -1;
        if (!Number.isInteger(f) || f < 0 || f >= this.fields.length) return;
        for (const u of units) if (UNITS[w.utype[u]!]!.role === 'harvester') this.startHarvest(u, f);
        return;
      }
      case CMD_BUILD:
        this.commandBuild(cmd);
        return;
      case CMD_BUILD_WALL:
        this.commandWall(cmd);
        return;
      case CMD_GARRISON:
        this.commandGarrison(cmd, units);
        return;
      case CMD_UNLOAD:
        if (!this.ownDone(cmd.target)) return;
        if (this.isTech(cmd.target!)) this.release(cmd.target!);
        else this.unload(cmd.target!);
        return;
      case CMD_MEND:
        if (Number.isInteger(cmd.target)) this.sendMenders(cmd.target!, units);
        return;
      case CMD_BOARD:
        this.commandBoard(cmd, units);
        return;
      case CMD_GET_OUT:
        for (const u of units) this.getOut(u);
        return;
      case CMD_RESEARCH:
        this.commandResearch(cmd);
        return;
      case CMD_PAUSE: {
        const b = this.buildings[cmd.target ?? -1];
        if (b && b.owner === 0 && (b.state === B_RISING || (b.state === B_DONE && b.repairing))) b.paused = cmd.on === 1 ? 1 : 0;
        return;
      }
      case CMD_CANCEL_REPAIR: {
        const b = this.ownDone(cmd.target);
        if (!b) return;
        b.repairing = 0;
        b.paused = 0;
        return;
      }
      case CMD_REPAIR: {
        const b = this.ownDone(cmd.target);
        if (b && b.hp < BUILDINGS[b.type]!.hp) {
          b.repairing = 1;
          b.paused = 0;
        }
        return;
      }
      case CMD_QUEUE: {
        const b = this.ownDone(cmd.target);
        const u = cmd.unit ?? -1;
        if (!b || !BUILDINGS[b.type]!.trains.includes(u) || unitNeeds(this, 0, u) >= 0) return;
        const has = b.queue.filter((q) => q === u).length;
        const add = Math.min(wholeCount(cmd.count), ECONOMY.queueLength - has);
        // More of a type already waiting joins the others of its type.
        const at = has > 0 ? b.queue.lastIndexOf(u) + 1 : b.queue.length;
        for (let k = 0; k < add; k++) b.queue.splice(at, 0, u);
        return;
      }
      case CMD_DEQUEUE: {
        const b = this.ownDone(cmd.target);
        if (!b) return;
        for (let k = wholeCount(cmd.count); k > 0; k--) {
          const at = b.queue.lastIndexOf(cmd.unit ?? -1);
          if (at < 0) return;
          b.queue.splice(at, 1);
          if (at === 0) {
            this.players[0]!.cScrap += b.qSpent;
            b.qSpent = 0;
          }
        }
        return;
      }
      case CMD_RALLY: {
        const b = this.ownDone(cmd.target);
        const x = cmd.x ?? -1;
        const y = cmd.y ?? -1;
        if (!b || !Number.isInteger(x) || !Number.isInteger(y)) return;
        b.rallyX = Math.max(0, Math.min(F.fromInt(w.map.width) - 1, x));
        b.rallyY = Math.max(0, Math.min(F.fromInt(w.map.height) - 1, y));
        return;
      }
      case CMD_SELL: {
        const id = cmd.target ?? -1;
        const b = Number.isInteger(id) ? this.buildings[id] : undefined;
        if (!b || b.owner !== 0 || b.state === B_GONE || BUILDINGS[b.type]!.role === 'hq' || BUILDINGS[b.type]!.role === 'tech') return;
        const t = BUILDINGS[b.type]!;
        // Half back for a finished building; a site not finished gives back all it took.
        const back = (b.state === B_DONE ? Math.trunc((t.cost * 100) / 2) : b.spent) + b.qSpent;
        this.players[0]!.cScrap += back;
        this.removeBuilding(id);
        w.emit(EV_SOLD, id, b.type, 0, Math.trunc(back / 100), 0, 0);
        return;
      }
    }
  }

  /** The player's finished building `id`, if it is one. */
  private ownDone(id: number | undefined): Building | undefined {
    if (id === undefined || !Number.isInteger(id)) return undefined;
    const b = this.buildings[id];
    return b && b.owner === 0 && b.state === B_DONE ? b : undefined;
  }

  /** Places a building; it starts going up at once. */
  private commandBuild(cmd: Command): void {
    const w = this.world;
    const type = cmd.building ?? -1;
    const tx = cmd.x ?? -1;
    const ty = cmd.y ?? -1;
    if (![type, tx, ty].every(Number.isInteger)) return;
    const why = this.checkSite(type, tx, ty);
    if (why !== PLACE_OK) {
      w.emit(EV_REFUSED, why, type, 0, 0, 0, 0);
      return;
    }
    this.addBuilding(type, 0, tx, ty, B_RISING);
    this.mapChanged(0);
    this.updateFences(); // it may stand between two pylons
  }

  /** A straight line of wall segments or fence pylons; those that may not go there are left out. */
  private commandWall(cmd: Command): void {
    const w = this.world;
    const type = cmd.building ?? -1;
    const x = cmd.x ?? -1;
    const y = cmd.y ?? -1;
    const x2 = cmd.x2 ?? x;
    const y2 = cmd.y2 ?? y;
    if (![type, x, y, x2, y2].every(Number.isInteger)) return;
    if (!drawnInLines(type)) {
      w.emit(EV_REFUSED, PLACE_NOT_BUILDABLE, type, 0, 0, 0, 0);
      return;
    }
    const tiles = wallLine(x, y, x2, y2, lineStep(type));
    // Every segment is checked against the base as it stands, so a line can't
    // reach past the build radius by leaning on its own segments.
    const ok: number[] = [];
    let firstWhy = PLACE_OK;
    for (let k = 0; k < tiles.length; k += 2) {
      const why = this.checkSite(type, tiles[k]!, tiles[k + 1]!);
      if (why === PLACE_OK) ok.push(tiles[k]!, tiles[k + 1]!);
      else if (firstWhy === PLACE_OK) firstWhy = why;
    }
    if (ok.length === 0) {
      w.emit(EV_REFUSED, firstWhy, type, 0, 0, 0, 0);
      return;
    }
    for (let k = 0; k < ok.length; k += 2) {
      const old = this.world.map.building[ok[k + 1]! * w.map.width + ok[k]!]!;
      if (old >= 0) this.thicken(old, type);
      else this.addBuilding(type, 0, ok[k]!, ok[k + 1]!, B_RISING);
    }
    this.mapChanged(0);
    this.updateFences();
  }

  /** Wall segment `id` becomes the thicker `type` at once, for the difference in price, if there is Scrap for it. */
  private thicken(id: number, type: number): void {
    const b = this.buildings[id]!;
    const [from, to] = [BUILDINGS[b.type]!, BUILDINGS[type]!];
    const p = this.players[b.owner]!;
    const pay = (to.cost - from.cost) * 100;
    if (p.cScrap < pay) return;
    p.cScrap -= pay;
    b.type = type;
    b.spent += pay;
    b.hp += to.hp - from.hp;
  }

  /** Sky Crane u sets a finished Pillbox down right below it, for its full price. Returns whether it did. */
  dropPillbox(u: number): boolean {
    const w = this.world;
    const owner = w.team[u]!;
    const p = this.players[owner]!;
    const faction = UNITS[w.utype[u]!]!.faction;
    const t = BUILDINGS.find((b) => b.faction === faction && b.id === 'pillbox')!;
    const tx = (w.x[u]! - ((t.w * F.ONE) >> 1) + F.HALF) >> F.FRACTION_BITS;
    const ty = (w.y[u]! - ((t.h * F.ONE) >> 1) + F.HALF) >> F.FRACTION_BITS;
    const price = t.cost * 100;
    const why = p.headless ? PLACE_NO_HQ : p.cScrap < price ? PLACE_NO_SCRAP : siteReason(this.place, owner, t.index, tx, ty);
    if (why !== PLACE_OK) {
      if (owner === 0) w.emit(EV_REFUSED, why, t.index, 0, 0, 0, 0);
      return false;
    }
    p.cScrap -= price;
    const id = this.addBuilding(t.index, owner, tx, ty, B_RISING);
    this.buildings[id]!.spent = price;
    this.finish(id);
    this.mapChanged(owner);
    this.updateFences();
    return true;
  }

  /** Whether unit i is close enough to one of its player's Helipads to be served there. */
  atPad(i: number): boolean {
    const w = this.world;
    return this.buildings.some((b, id) => {
      if (b.owner !== w.team[i] || b.state !== B_DONE || BUILDINGS[b.type]!.role !== 'pad') return false;
      const [x, y] = this.middleOf(id);
      return F.distance(w.x[i]!, w.y[i]!, x, y) <= COMBAT.dropPillbox.radius;
    });
  }

  /** PLACE_OK when the player may start a building of `type` at (tx, ty) and the spot isn't walled off. */
  private checkSite(type: number, tx: number, ty: number): number {
    const w = this.world;
    const why = canPlace(this.place, 0, this.players[0]!.faction, type, tx, ty);
    if (why !== PLACE_OK) return why;
    const t = BUILDINGS[type]!;
    // A wall drawn over a thinner one: that spot is taken, and stays so.
    const old = this.buildings[w.map.building[ty * w.map.width + tx]!];
    if (old && thickens(old, 0, type)) return PLACE_OK;
    for (let y = ty; y < ty + t.h; y++) {
      for (let x = tx; x < tx + t.w; x++) if (!w.viewOf(0).reachable[y * w.map.width + x]) return PLACE_UNREACHABLE;
    }
    return PLACE_OK;
  }

  startHarvest(u: number, field: number): void {
    const w = this.world;
    w.resetOrder(u);
    w.order[u] = ORDER_HARVEST;
    this.hField[u] = field;
    this.hState[u] = this.cargo[u]! >= UNITS[w.utype[u]!]!.load ? H_TO_REFINERY : H_SEEK;
    this.idle[u] = 0;
  }

  // ---- steering (called from the world's movement, in unit order) --------------

  /**
   * Drives unit i to the edge of building `id`; calls `arrived` (and returns 0)
   * once it is within reach of the walls.
   */
  private approach(i: number, id: number, arrived: () => void): number {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const x = w.x[i]!;
    const y = w.y[i]!;
    const left = F.fromInt(b.tx);
    const top = F.fromInt(b.ty);
    const right = left + t.w * F.ONE;
    const bottom = top + t.h * F.ONE;
    const nx = x < left ? left : x > right ? right : x;
    const ny = y < top ? top : y > bottom ? bottom : y;
    const d = F.distance(x, y, nx, ny);
    // Work from outside the walls: a unit inside the footprint would be pushed out when they rise.
    if (d <= ECONOMY.workReach && d >= F.HALF) {
      // Face the work.
      const cx = (left + right) >> 1;
      const cy = (top + bottom) >> 1;
      w.hull[i] = A.turnToward(w.hull[i]!, A.atan2(cy - y, cx - x), w.config.tank.hullTurnRate);
      arrived();
      return 0;
    }
    const cls = w.classOf(i);
    const [tx, ty, cell] = this.besideCell(id, x, y, cls, w.areaOf(i), w.team[i]!);
    // No room right beside it (other buildings stand close): the nearest spot will do.
    if (F.distance(x, y, tx, ty) <= F.HALF && this.edgeDistance(tx, ty, id) > F.ONE) {
      arrived();
      return 0;
    }
    return w.driveToward(i, tx, ty, cell, true);
  }

  /** Distance from (x, y) to the nearest point of building `id`. */
  private edgeDistance(x: Fixed, y: Fixed, id: number): number {
    const [px, py] = this.nearestPoint(id, x, y);
    return F.distance(x, y, px, py);
  }

  /**
   * The tile next to building `id` nearest (x, y) that a unit of size class `cls`
   * in connected area `area` can reach: its centre and index. If no tile right
   * beside the building will do, the nearest one that does.
   */
  besideCell(id: number, x: Fixed, y: Fixed, cls: number, area: number, team: number): [Fixed, Fixed, number] {
    const w = this.world;
    const view = w.viewOf(team);
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const size = w.map.width;
    const region = view.region[cls]!;
    let best = -1;
    let bestD = 0;
    for (let ty = b.ty - 1; ty <= b.ty + t.h; ty++) {
      for (let tx = b.tx - 1; tx <= b.tx + t.w; tx++) {
        if (tx >= b.tx && tx < b.tx + t.w && ty >= b.ty && ty < b.ty + t.h) continue;
        if (tx < 0 || ty < 0 || tx >= size || ty >= w.map.height) continue;
        const c = ty * size + tx;
        if (region[c] !== area) continue;
        const d = F.distance(x, y, F.fromInt(tx) + F.HALF, F.fromInt(ty) + F.HALF);
        if (best < 0 || d < bestD) {
          best = c;
          bestD = d;
        }
      }
    }
    if (best < 0) best = view.nearestIn(cls, area, F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty) + ((t.h * F.ONE) >> 1));
    if (best < 0) best = w.map.cellAt(x, y);
    const cx = best % size;
    return [F.fromInt(cx) + F.HALF, F.fromInt((best - cx) / size) + F.HALF, best];
  }

  /** Harvester: field, load, refinery, unload, repeat. Returns the speed. */
  steerHarvester(i: number): number {
    const w = this.world;
    const load = UNITS[w.utype[i]!]!.load;
    switch (this.hState[i]) {
      case H_SEEK: {
        let f = this.hField[i]!;
        if (f < 0 || this.fields[f]!.amount <= 0 || !this.canGo(i, F.fromInt(this.fields[f]!.x), F.fromInt(this.fields[f]!.y))) f = this.nearestField(i);
        if (f < 0) {
          this.hState[i] = this.cargo[i]! > 0 ? H_TO_REFINERY : H_WAIT;
          return 0;
        }
        this.hField[i] = f;
        this.hState[i] = H_TO_FIELD;
        return 0;
      }
      case H_TO_FIELD: {
        const f = this.fields[this.hField[i]!]!;
        const cx = F.fromInt(f.x) + F.HALF;
        const cy = F.fromInt(f.y) + F.HALF;
        if (F.distance(w.x[i]!, w.y[i]!, cx, cy) <= f.radius * F.ONE) {
          this.hState[i] = H_LOAD;
          return 0;
        }
        // Each harvester heads for its own spot in the field, so they don't queue.
        const a = (i * 1237) & 4095;
        const r = Math.trunc(((f.radius - 1) * F.ONE * ((i % 3) + 1)) / 3);
        const sx = cx + Math.trunc((A.cos(a) * r) / 1024);
        const sy = cy + Math.trunc((A.sin(a) * r) / 1024);
        return w.driveToward(i, sx, sy, w.map.cellAt(cx, cy), true);
      }
      case H_LOAD: {
        const f = this.fields[this.hField[i]!]!;
        const take = Math.min(ECONOMY.loadPerTick, f.amount, load - this.cargo[i]!);
        f.amount -= take;
        this.cargo[i]! += take;
        if (this.cargo[i]! >= load || f.amount <= 0) this.hState[i] = this.cargo[i]! > 0 ? H_TO_REFINERY : H_SEEK;
        return 0;
      }
      case H_TO_REFINERY: {
        let r = this.hRefinery[i]!;
        if (!this.isRefinery(r, w.team[i]!) || !this.canGo(i, ...this.dock(r))) r = this.nearestRefinery(i);
        if (r < 0) {
          this.hState[i] = H_WAIT;
          return 0;
        }
        this.hRefinery[i] = r;
        return this.approach(i, r, () => {
          this.hState[i] = H_UNLOAD;
        });
      }
      case H_UNLOAD: {
        const give = Math.min(Math.trunc((ECONOMY.unloadPerTick * UNITS[w.utype[i]!]!.unloadPercent) / 100), this.cargo[i]!);
        this.cargo[i]! -= give;
        this.players[w.team[i]!]!.cScrap += give * 100 * this.pace;
        if (this.cargo[i] === 0) this.hState[i] = H_SEEK;
        return 0;
      }
      default:
        // Waiting for a field with Scrap, or for a refinery.
        if ((w.tick + i) % 15 === 0) this.hState[i] = this.cargo[i]! >= load ? H_TO_REFINERY : H_SEEK;
        return 0;
    }
  }

  /** Whether unit i can drive to (x, y), as its side knows the map. Only asked once a bridge fell: until then all of the map hangs together. */
  canGo(i: number, x: Fixed, y: Fixed): boolean {
    const w = this.world;
    if (!w.map.split) return true;
    const map = w.viewOf(w.team[i]!);
    const cls = w.classOf(i);
    const c = map.nearestIn(cls, -1, x, y, 4);
    return c >= 0 && map.region[cls]![c] === w.areaOf(i);
  }

  private isRefinery(id: number, owner: number): boolean {
    const b = this.buildings[id];
    return !!b && b.owner === owner && b.state === B_DONE && BUILDINGS[b.type]!.role === 'refinery';
  }

  private nearestRefinery(i: number): number {
    const w = this.world;
    let best = -1;
    let bestD = 0;
    for (let id = 0; id < this.buildings.length; id++) {
      if (!this.isRefinery(id, w.team[i]!)) continue;
      const [dx, dy] = this.dock(id);
      if (!this.canGo(i, dx, dy)) continue;
      const d = F.distance(w.x[i]!, w.y[i]!, dx, dy);
      if (best < 0 || d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  private nearestField(i: number): number {
    const w = this.world;
    let best = -1;
    let bestD = 0;
    for (let f = 0; f < this.fields.length; f++) {
      const field = this.fields[f]!;
      if (field.amount <= 0 || !this.canGo(i, F.fromInt(field.x), F.fromInt(field.y))) continue;
      const d = F.distance(w.x[i]!, w.y[i]!, F.fromInt(field.x), F.fromInt(field.y));
      if (best < 0 || d < bestD) {
        best = f;
        bestD = d;
      }
    }
    return best;
  }

  // ---- output -----------------------------------------------------------------

  /** Every building's state, BUILDING_STRIDE whole numbers each. With fog, for side `viewer` 0, enemy buildings are as last seen. */
  writeBuildings(viewer = -1): Int32Array {
    const inside = new Map<number, number>();
    const w = this.world;
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.inside[i]! >= 0) inside.set(w.inside[i]!, (inside.get(w.inside[i]!) ?? 0) + 1);
    const out = new Int32Array(this.buildings.length * BUILDING_STRIDE);
    this.buildings.forEach((b, id) => {
      const o = id * BUILDING_STRIDE;
      out[o + BS_TYPE] = b.type;
      out[o + BS_OWNER] = b.owner;
      out[o + BS_TX] = b.tx;
      out[o + BS_TY] = b.ty;
      out[o + BS_LINK] = viewer >= 0 && this.sideOf(b.owner) !== this.sideOf(viewer) ? this.seenLink(b, this.sideOf(viewer)) : b.link;
      if (viewer === 0 && this.sideOf(b.owner) !== 0 && !this.inSight(id, 0)) {
        out[o + BS_OWNER] = b.mOwner;
        out[o + BS_STATE] = b.mState;
        out[o + BS_PROGRESS] = b.mProgress;
        out[o + BS_HP] = b.mHp;
        out[o + BS_AIM] = b.mAim;
        for (let k = 0; k < QUEUE_GROUPS; k++) out[o + BS_QUEUE + 2 * k] = -1;
        out[o + BS_RALLY_X] = -1;
        out[o + BS_RALLY_Y] = -1;
        return;
      }
      out[o + BS_STATE] = b.state;
      out[o + BS_PROGRESS] = this.progressOf(b);
      out[o + BS_HP] = b.hp;
      out[o + BS_WORKING] = (b.state === B_RISING ? 1 : b.repairing ? 2 : 0) + (b.working ? 4 : 0) + (b.paused ? 8 : 0) + (b.corroded > w.tick ? 16 : 0) + (b.off > w.tick ? 32 : 0);
      out[o + BS_QUEUE_LEN] = b.queue.length;
      for (let k = 0; k < QUEUE_GROUPS; k++) out[o + BS_QUEUE + 2 * k] = -1;
      const kinds = [...new Set(b.queue)].slice(0, QUEUE_GROUPS);
      kinds.forEach((u, k) => {
        out[o + BS_QUEUE + 2 * k] = u;
        out[o + BS_QUEUE + 2 * k + 1] = b.queue.filter((q) => q === u).length;
      });
      if (b.owner === viewer || viewer < 0) {
        out[o + BS_RESEARCH] = b.research;
        out[o + BS_RESEARCH_PROGRESS] = b.research ? Math.trunc((b.rSpent * 10) / COMBAT.upgrades[b.research - 1]!.cost) : 0;
      }
      const head = b.queue.length > 0 ? UNITS[b.queue[0]!]!.cost * 100 : 0;
      out[o + BS_QUEUE_PROGRESS] = head > 0 ? Math.trunc((b.qSpent * 1000) / head) : 0;
      out[o + BS_RALLY_X] = b.rallyX;
      out[o + BS_RALLY_Y] = b.rallyY;
      out[o + BS_AIM] = b.aim;
      out[o + BS_INSIDE] = viewer >= 0 && b.owner !== viewer ? 0 : (inside.get(id) ?? 0);
    });
    return out;
  }

  writePlayers(): Int32Array {
    const out = new Int32Array(this.players.length * PLAYER_STRIDE);
    this.players.forEach((p, k) => {
      out[k * PLAYER_STRIDE] = p.faction;
      out[k * PLAYER_STRIDE + 1] = Math.trunc(p.cScrap / 100);
      out[k * PLAYER_STRIDE + 2] = p.powerMade;
      out[k * PLAYER_STRIDE + 3] = p.powerUsed;
      out[k * PLAYER_STRIDE + PS_BUILT] = p.built;
      out[k * PLAYER_STRIDE + PS_LOST] = p.lost;
      out[k * PLAYER_STRIDE + PS_KILLED] = p.killed;
      out[k * PLAYER_STRIDE + PS_BLOST] = p.bLost;
      out[k * PLAYER_STRIDE + PS_BKILLED] = p.bKilled;
      out[k * PLAYER_STRIDE + PS_OUT] = p.out;
      out[k * PLAYER_STRIDE + PS_BACKUP] = this.hasBank(k) ? COMBAT.bank.backupTicks - p.bankUsed : 0;
      out[k * PLAYER_STRIDE + PS_SURGE] = p.surge;
      out[k * PLAYER_STRIDE + PS_SURGE_COOL] = p.surgeCool;
      out[k * PLAYER_STRIDE + PS_UPGRADES] = p.upgrades;
    });
    for (const b of this.buildings) if (b.state === B_DONE && BUILDINGS[b.type]!.strike) out[b.owner * PLAYER_STRIDE + PS_STRIKE] = 1 + strikeWait(this, b);
    return out;
  }

  writeFields(): Int32Array {
    const out = new Int32Array(this.fields.length * FIELD_STRIDE);
    this.fields.forEach((f, k) => {
      out.set([f.x, f.y, f.radius, f.amount, f.max], k * FIELD_STRIDE);
    });
    return out;
  }

  /** Feeds every rules value into the checksum. */
  mixInto(mix: (v: number) => void): void {
    for (const p of this.players) {
      mix(p.faction);
      mix(p.cScrap);
      mix(p.powerMade);
      mix(p.powerUsed);
      mix(p.built);
      mix(p.lost);
      mix(p.killed);
      mix(p.bLost);
      mix(p.bKilled);
      if (p.out) mix(1); // left out while 0, so saves from before 0.15.0 still check out
      if (p.bankUsed || p.surge || p.surgeCool) for (const v of [p.bankUsed, p.surge, p.surgeCool]) mix(v); // the same for 0.17.0
      if (p.upgrades) mix(p.upgrades);
      if (p.headless) mix(1);
    }
    mix(this.winner);
    for (let p = 1; p < this.players.length; p++) {
      mix(this.aiWaves[p]!);
      mix(this.aiNextWave[p]!);
      mix(this.aiGatherX[p]!);
      mix(this.aiGatherY[p]!);
      for (let k = p * AI_STRIDE; k < (p + 1) * AI_STRIDE; k++) if (this.ai[k]) mix(this.ai[k]!);
    }
    mix(this.buildings.length);
    for (const b of this.buildings) {
      mix(b.type);
      mix(b.owner);
      mix(b.tx);
      mix(b.ty);
      mix(b.state);
      mix(b.spent);
      mix(b.hp);
      mix(b.queue.length);
      for (const q of b.queue) mix(q);
      mix(b.qSpent);
      mix(b.rallyX);
      mix(b.rallyY);
      mix(b.repairing);
      mix(b.working);
      mix(b.repairRem);
      mix(b.target);
      mix(b.reload);
      mix(b.aim);
      mix(b.aiNext);
      mix(b.fought);
      mix(b.seenBy);
      mix(b.mState);
      mix(b.mProgress);
      mix(b.mHp);
      mix(b.mAim);
      if (b.ghostFor) mix(b.ghostFor);
      if (b.link || b.linkSeen) mix(b.link * 64 + b.linkSeen);
      if (b.corroded > this.world.tick) mix(b.corroded);
      if (b.off > this.world.tick) mix(b.off);
      if (b.research) mix(b.research * 1_000_000 + b.rSpent);
      if (b.charge) mix(b.charge);
      if (b.mOwner !== b.owner) mix(b.mOwner);
      if (b.paused) mix(1); // left out while 0, so saves from 0.9.0 still check out
    }
    if (this.strikes.some((v) => v)) for (const v of this.strikes) mix(v);
    // Left out in matches without them, so older saves still check out.
    if (this.setup.crates) for (const list of [this.crates, this.scanUntil]) for (const v of list) mix(v);
    for (const v of this.bridgeHp) mix(v);
    for (const f of this.fields) mix(f.amount);
    const w = this.world;
    for (let i = 0; i < w.unitCount; i++) {
      mix(this.hState[i]!);
      mix(this.cargo[i]!);
      mix(this.hField[i]!);
      mix(this.hRefinery[i]!);
      mix(this.idle[i]!);
    }
  }
}

/**
 * Tiles of a wall line from (x, y) towards (x2, y2): straight along the longer
 * direction, at most wallMaxSegments long, every `step` tiles. Returns x, y pairs.
 */
export function wallLine(x: number, y: number, x2: number, y2: number, every = 1): number[] {
  const dx = x2 - x;
  const dy = y2 - y;
  const alongX = Math.abs(dx) >= Math.abs(dy);
  const n = Math.min(ECONOMY.wallMaxSegments, (alongX ? Math.abs(dx) : Math.abs(dy)) + 1);
  const step = (alongX ? dx : dy) < 0 ? -1 : 1;
  const out: number[] = [];
  for (let k = 0; k < n; k += every) out.push(alongX ? x + k * step : x, alongX ? y : y + k * step);
  return out;
}

export { B_DONE, B_GONE, B_RISING };
