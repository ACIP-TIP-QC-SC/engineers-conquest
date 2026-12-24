import {
  CMD_ABILITY,
  CMD_ATTACK,
  CMD_BOARD,
  CMD_BUILD,
  CMD_BUILD_WALL,
  CMD_FORCE_FIRE,
  CMD_GARRISON,
  CMD_MEND,
  CMD_GET_OUT,
  CMD_HARVEST,
  CMD_GUARD,
  CMD_MOVE,
  CMD_RALLY,
  CMD_SCATTER,
  CMD_STOP,
  CMD_UNLOAD,
  CMD_WAYPOINTS,
  MOVE_ATTACK,
  MOVE_FORCE,
  MOVE_NORMAL,
  type Command,
} from '../sim/commands';
import type { GestureEvent } from './gestures/recognizer';
import { AIMED, BUILDINGS, type AbilityName } from '../sim/catalog';
import { PLACE_MESSAGES, PLACE_OK } from '../sim/placement';
import { drawnInLines, lineStep, wallLine } from '../sim/base';

/**
 * What the player's taps mean: selection, the command bar, groups and alerts.
 * No DOM here. The screen supplies picking and the camera through `ControlsHost`,
 * and receives orders through `send`, so every rule can be tested directly.
 * Ground spots are sub-tiles (1,024 per tile), as the rules use.
 */

export interface Spot {
  x: number;
  y: number;
}

export interface ControlsHost {
  /** The unit drawn nearest the screen point (within a finger's width), or -1. */
  pick(sx: number, sy: number): number;
  /** The ground under a screen point, in sub-tiles, or null. */
  ground(sx: number, sy: number): Spot | null;
  isMine(unit: number): boolean;
  /** Whether a unit is an ally's: it can be guarded, but not ordered or attacked. */
  isAlly?(unit: number): boolean;
  isAlive(unit: number): boolean;
  /** Unit type, for Same type. Every test tank is type 0 for now. */
  typeOf(unit: number): number;
  /** The player's living units drawn inside a screen rectangle. */
  mineInRect(x0: number, y0: number, x1: number, y1: number): number[];
  /** The player's living units on screen. */
  mineOnScreen(): number[];
  /** All the player's living units. */
  allMine(): number[];
  unitSpot(unit: number): Spot;
  /** The centre of the player's base. */
  home(): Spot;
  /** Move the camera to look at a ground spot. */
  lookAt(spot: Spot): void;
  send(cmd: Command): void;
  /** Feedback: a ground marker where an order went. */
  marker(spot: Spot, kind: 'move' | 'attack' | 'force' | 'guard' | 'cancel'): void;
  /** Short message for the player. */
  say(text: string): void;
  /** Confirmation sound. */
  sound(kind: 'select' | 'order' | 'attack' | 'cancel' | 'group'): void;

  // Match mode only (base building). Leave out for the tank tests.
  /** 'tank' or 'harvester'. */
  roleOf?(unit: number): string;
  /** PLACE_OK, or why the player's building `type` can't go at tile (tx, ty). */
  canPlace?(type: number, tx: number, ty: number): number;
  /** Shows the see-through building while placing, or hides it with null. */
  showGhost?(ghost: Placement | null): void;
  /** Any of the player's buildings at a ground spot (finished or not), or -1. */
  buildingAt?(spot: Spot): number;
  /** An enemy building standing at a ground spot, or -1. Not a wall: see enemyWallAt. */
  enemyBuildingAt?(spot: Spot): number;
  /** Whether an enemy wall stands at a ground spot. */
  enemyWallAt?(spot: Spot): boolean;
  /** Whether the player's building trains units (so it has a rally point). */
  trains?(building: number): boolean;
  /** Whether the player's building mends vehicles. */
  repairs?(building: number): boolean;
  /** Whether a unit is a vehicle such a building can mend. */
  vehicle?(unit: number): boolean;
  /** The salvage field at a ground spot, or -1. */
  fieldAt?(spot: Spot): number;
  /** What a unit's Ability button does, '' for nothing. */
  abilityOf?(unit: number): AbilityName;
  /** Updates until the unit's ability is ready: 0 for ready, -1 when it can't be used at all now. */
  abilityWait?(unit: number): number;
  /** Whether a soldier is dug in. */
  dugIn?(unit: number): boolean;
  /** Soldiers inside the player's building and how many fit, or null when it takes none. */
  garrison?(building: number): { inside: number; room: number } | null;
  /** For a Capacitor Bank of the player's: updates until its next Surge; null for other buildings. */
  surgeWait?(building: number): number | null;
  /** For a finished Capstone of the player's: updates until it can strike, 0 when it is ready; null for other buildings. */
  strikeWait?(building: number): number | null;
  /** Starts aiming that Capstone's strike in the middle of the screen (startStrike). */
  aimStrike?(building: number): void;
  /** The top-left tile of the square Capstone type `type` hits when aimed at `spot`. */
  strikeCorner?(type: number, spot: Spot): [number, number];
  /** Places taken in the player's carrier and how many it has, and the vehicles among its load; or null when the unit carries nobody. */
  carrier?(unit: number): { inside: number; room: number; vehicles: number } | null;
  /** Whether a unit can go into carrier `carrier`. */
  rider?(unit: number, carrier: number): boolean;
  /** Whether a unit can go inside such a building. */
  soldier?(unit: number): boolean;
  /** Whether a unit is an Engineer: repairs buildings and occupies tech buildings. */
  engineer?(unit: number): boolean;
  /** The tech building at a ground spot: whether you, a friend, a foe or nobody holds it, and its name and use. Null when there is none. */
  techAt?(spot: Spot): TechHere | null;
  /** The damaged building of the player or an ally at a ground spot, or -1. */
  damagedAt?(spot: Spot): number;
}

/** A tech building that was tapped. */
export interface TechHere {
  id: number;
  held: 'mine' | 'friend' | 'foe' | 'nobody';
  name: string;
  /** What it does, as in "heals your soldiers near it". */
  use: string;
}

/** What the Ability button shows. */
export interface AbilityButton {
  label: string;
  /** Whether a press would do something. */
  ready: boolean;
  /** Updates until the first unit is ready again, 0 when one is. */
  wait: number;
}

/**
 * A building being placed: its type, top-left tile, and whether it fits there.
 * A wall is a line from (tx, ty) to (tx2, ty2): `cells` holds its tiles as x, y
 * pairs and `fits` says which of them may be built; `ok` when any may.
 * Also a Capstone's strike being aimed: `strike` is the building, and (tx, ty) its square's top-left tile.
 */
export interface Placement {
  type: number;
  tx: number;
  ty: number;
  ok: boolean;
  strike?: number;
  wall?: boolean;
  tx2?: number;
  ty2?: number;
  cells?: number[];
  fits?: boolean[];
}

/** Commands that wait for the next tap, plus Queue moves which stays on. */
export type TapMode = 'ability' | 'attackMove' | 'forceMove' | 'forceFire' | 'moveGuard' | 'queue';

export const GROUP_COUNT = 9;
/** Two presses of Same type or All on screen within this time select the whole map. */
export const BUTTON_DOUBLE_MS = 450;
/** A queued stop this close to the first one closes the loop (patrol). Sub-tiles. */
export const LOOP_CLOSE_DISTANCE = 2048;
/** Alert messages at most this often (milliseconds). */
export const ALERT_TOAST_MS = 10_000;

export class Controls {
  private readonly host: ControlsHost;
  private sel: number[] = [];
  private tapMode: TapMode | null = null;
  private queued: Spot[] = [];
  private readonly groups: number[][] = Array.from({ length: GROUP_COUNT }, () => []);
  private lastButton = { name: '', t: -1e9 };
  private nextCursor = -1;
  private alert: Spot | null = null;
  private lastAlertToast = -1e9;
  private placing: Placement | null = null;
  private building = -1;
  /** Called after anything the buttons show changes. */
  onChange: () => void = () => {};

  constructor(host: ControlsHost) {
    this.host = host;
  }

  get selection(): readonly number[] {
    return this.sel;
  }

  get mode(): TapMode | null {
    return this.tapMode;
  }

  get queue(): readonly Spot[] {
    return this.queued;
  }

  get lastAlert(): Spot | null {
    return this.alert;
  }

  /** The player's building selected (its panel shows), or -1. */
  get selectedBuilding(): number {
    return this.building;
  }

  /** Selects one of the player's buildings, dropping any unit selection. */
  selectBuilding(id: number): void {
    this.clearMode();
    this.sel = [];
    this.building = id;
    this.onChange();
  }

  /** The building being placed, or null. */
  get placement(): Placement | null {
    return this.placing;
  }

  // ---- placing buildings (match mode) ---------------------------------------------

  /** Starts placing `type`, centred on the ground spot `at` (the middle of the screen). */
  startPlacing(type: number, at: Spot): void {
    if (!BUILDINGS[type]) return;
    this.clearMode();
    this.building = -1;
    const wall = drawnInLines(type);
    this.placing = wall ? { type, tx: 0, ty: 0, ok: false, wall: true } : { type, tx: 0, ty: 0, ok: false };
    this.movePlacement(at);
    // Start on the nearest spot that fits, searching outward from the middle.
    const p = this.placing;
    const canPlace = this.host.canPlace;
    if (!p.ok && canPlace) {
      const cx = p.tx;
      const cy = p.ty;
      search: for (let r = 1; r <= 12; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            if (canPlace(type, cx + dx, cy + dy) === PLACE_OK) {
              if (p.wall) {
                this.setWall(cx + dx, cy + dy, cx + dx, cy + dy);
              } else {
                p.tx = cx + dx;
                p.ty = cy + dy;
                p.ok = true;
                this.host.showGhost?.({ ...p });
                this.onChange();
              }
              break search;
            }
          }
        }
      }
    }
    this.host.say(
      wall ? 'Drag one finger to draw the line, then tap Place. Hold to cancel.' : 'Drag or tap to move it, then tap Place. Hold to cancel.',
    );
  }

  /** Starts aiming the strike of the player's Capstone `building`, of catalog type `type`, at the ground spot `at`. */
  startStrike(building: number, type: number, at: Spot): void {
    const strike = BUILDINGS[type]?.strike;
    if (!strike || this.host.strikeWait?.(building) !== 0) return;
    this.clearMode();
    this.building = -1;
    this.placing = { type, tx: 0, ty: 0, ok: true, strike: building };
    this.movePlacement(at);
    this.host.say('Drag or tap to aim, then tap Strike');
  }

  /** Sets a wall line from tile (x, y) towards tile (x2, y2) and checks each segment. */
  private setWall(x: number, y: number, x2: number, y2: number): void {
    const p = this.placing;
    if (!p) return;
    const cells = wallLine(x, y, x2, y2, lineStep(p.type));
    const fits: boolean[] = [];
    for (let k = 0; k < cells.length; k += 2) fits.push((this.host.canPlace?.(p.type, cells[k]!, cells[k + 1]!) ?? PLACE_OK) === PLACE_OK);
    p.tx = x;
    p.ty = y;
    p.tx2 = cells[cells.length - 2]!;
    p.ty2 = cells[cells.length - 1]!;
    p.cells = cells;
    p.fits = fits;
    p.ok = fits.some((f) => f);
    this.host.showGhost?.({ ...p, cells: [...cells], fits: [...fits] });
    this.onChange();
  }

  /** Wall placing: a drag from one ground spot to another draws the line. */
  dragWall(from: Spot, to: Spot): void {
    if (!this.placing?.wall) return;
    this.setWall(Math.floor(from.x / 1024), Math.floor(from.y / 1024), Math.floor(to.x / 1024), Math.floor(to.y / 1024));
  }

  /** Centres the building being placed on a ground spot, snapped to whole tiles. */
  movePlacement(at: Spot): void {
    const p = this.placing;
    if (!p) return;
    if (p.wall) {
      const x = Math.floor(at.x / 1024);
      const y = Math.floor(at.y / 1024);
      this.setWall(x, y, x, y);
      return;
    }
    if (p.strike !== undefined) {
      [p.tx, p.ty] = this.host.strikeCorner?.(p.type, at) ?? [0, 0];
      this.host.showGhost?.({ ...p });
      this.onChange();
      return;
    }
    const t = BUILDINGS[p.type]!;
    p.tx = Math.round(at.x / 1024 - t.w / 2);
    p.ty = Math.round(at.y / 1024 - t.h / 2);
    p.ok = (this.host.canPlace?.(p.type, p.tx, p.ty) ?? PLACE_OK) === PLACE_OK;
    this.host.showGhost?.({ ...p });
    this.onChange();
  }

  /** Re-checks the spot (the base may have changed since). */
  refreshPlacement(): void {
    const p = this.placing;
    if (!p) return;
    if (p.strike !== undefined) {
      // The Capstone was destroyed or sold while aiming.
      if (this.host.strikeWait?.(p.strike) !== 0) this.cancelPlacement();
      return;
    }
    if (p.wall) {
      const cells = p.cells ?? [];
      const same = (p.fits ?? []).every(
        (f, k) => f === ((this.host.canPlace?.(p.type, cells[2 * k]!, cells[2 * k + 1]!) ?? PLACE_OK) === PLACE_OK),
      );
      if (!same) this.setWall(p.tx, p.ty, p.tx2 ?? p.tx, p.ty2 ?? p.ty);
      return;
    }
    const ok = (this.host.canPlace?.(p.type, p.tx, p.ty) ?? PLACE_OK) === PLACE_OK;
    if (ok !== p.ok) {
      p.ok = ok;
      this.host.showGhost?.({ ...p });
      this.onChange();
    }
  }

  /** Place: the building starts going up there, or says why it can't go there. Returns true when sent. */
  confirmPlacement(): boolean {
    const p = this.placing;
    if (!p) return false;
    if (p.strike !== undefined) {
      const half = BUILDINGS[p.type]!.strike!.tiles / 2;
      const spot = { x: (p.tx + half) * 1024, y: (p.ty + half) * 1024 };
      this.host.send({ kind: CMD_ABILITY, units: [], target: p.strike, ...spot });
      this.host.marker(spot, 'force');
      this.host.sound('order');
      this.cancelPlacement(true);
      return true;
    }
    if (p.wall) {
      if (!p.ok) {
        this.host.say(PLACE_MESSAGES[this.host.canPlace?.(p.type, p.tx, p.ty) ?? PLACE_OK] ?? 'It cannot go there');
        this.host.sound('cancel');
        return false;
      }
      this.host.send({ kind: CMD_BUILD_WALL, units: [], building: p.type, x: p.tx, y: p.ty, x2: p.tx2 ?? p.tx, y2: p.ty2 ?? p.ty });
      this.host.marker({ x: p.tx * 1024 + 512, y: p.ty * 1024 + 512 }, 'move');
      this.host.sound('order');
      this.cancelPlacement(true);
      return true;
    }
    const why = this.host.canPlace?.(p.type, p.tx, p.ty) ?? PLACE_OK;
    if (why !== PLACE_OK) {
      this.host.say(PLACE_MESSAGES[why] ?? 'It cannot go there');
      this.host.sound('cancel');
      return false;
    }
    this.host.send({ kind: CMD_BUILD, units: [], building: p.type, x: p.tx, y: p.ty });
    const t = BUILDINGS[p.type]!;
    this.host.marker({ x: (p.tx + t.w / 2) * 1024, y: (p.ty + t.h / 2) * 1024 }, 'move');
    this.host.sound('order');
    this.cancelPlacement(true);
    return true;
  }

  cancelPlacement(quiet = false): void {
    if (!this.placing) return;
    this.placing = null;
    this.host.showGhost?.(null);
    if (!quiet) this.host.sound('cancel');
    this.onChange();
  }

  /** While placing, one finger moves the building and a hold cancels. */
  private placingGesture(e: GestureEvent): void {
    switch (e.kind) {
      case 'tap':
      case 'doubleTap': {
        const spot = this.host.ground(e.x, e.y);
        if (spot) this.movePlacement(spot);
        break;
      }
      case 'boxStart':
      case 'boxMove':
      case 'boxEnd': {
        const spot = this.host.ground(e.x1, e.y1);
        if (this.placing?.wall) {
          // A wall is drawn from where the finger went down to where it is.
          const from = this.host.ground(e.x0, e.y0);
          if (from && spot) this.dragWall(from, spot);
        } else if (spot) {
          this.movePlacement(spot);
        }
        break;
      }
      case 'hold':
      case 'holdTap':
      case 'cancel':
        this.cancelPlacement();
        break;
      default:
        break;
    }
  }

  /**
   * Units that died leave the selection and their groups for good: a unit that
   * comes back later is a new tank, not a member. Call on every rules update.
   */
  prune(): void {
    let changed = false;
    const kept = this.sel.filter((u) => this.host.isAlive(u));
    if (kept.length !== this.sel.length) {
      this.sel = kept;
      if (kept.length === 0) this.clearMode();
      changed = true;
    }
    for (const g of this.groups) {
      const alive = g.filter((u) => this.host.isAlive(u));
      if (alive.length !== g.length) {
        g.length = 0;
        g.push(...alive);
        changed = true;
      }
    }
    if (changed) this.onChange();
  }

  /** Selects the player's living units among `units`, as many as there are. */
  select(units: readonly number[]): void {
    const pool = [...new Set(units)].filter((u) => this.host.isMine(u) && this.host.isAlive(u));
    this.sel = pool.sort((a, b) => a - b);
    if (this.sel.length) this.building = -1;
    if (this.sel.length === 0) this.clearMode();
    this.onChange();
  }

  reset(): void {
    this.placing = null;
    this.building = -1;
    this.host.showGhost?.(null);
    this.sel = [];
    this.tapMode = null;
    this.queued = [];
    for (const g of this.groups) g.length = 0;
    this.alert = null;
    this.nextCursor = -1;
    this.onChange();
  }

  /** Handles one recognised gesture. */
  gesture(e: GestureEvent): void {
    if (this.placing) {
      this.placingGesture(e);
      return;
    }
    switch (e.kind) {
      case 'tap':
        this.tap(e.x, e.y);
        break;
      case 'doubleTap':
        this.doubleTap(e.x, e.y);
        break;
      case 'boxEnd':
        this.select(this.host.mineInRect(e.x0, e.y0, e.x1, e.y1));
        if (this.sel.length) this.host.sound('select');
        break;
      case 'hold':
        this.cancel();
        break;
      case 'holdTap':
      case 'cancel':
        this.cancelAt(e.x, e.y);
        break;
      default:
        break;
    }
  }

  // ---- taps ------------------------------------------------------------------

  private tap(sx: number, sy: number): void {
    const unit = this.host.pick(sx, sy);
    const spot = this.host.ground(sx, sy);
    const mine = unit >= 0 && this.host.isMine(unit);
    const ally = unit >= 0 && !mine && (this.host.isAlly?.(unit) ?? false);
    const enemy = unit >= 0 && !mine && !ally;
    const have = this.sel.length > 0;

    switch (this.tapMode) {
      case 'ability':
        if (spot && have) this.send({ kind: CMD_ABILITY, units: this.sel.filter((u) => this.host.abilityOf?.(u)), x: spot.x, y: spot.y }, spot, 'force');
        this.clearMode();
        return;
      case 'forceFire':
        if (spot && have) {
          const at = unit >= 0 ? this.host.unitSpot(unit) : spot;
          this.send({ kind: CMD_FORCE_FIRE, units: this.sel, x: at.x, y: at.y }, at, 'force');
        }
        this.clearMode();
        return;
      case 'forceMove':
        if (spot && have) this.send({ kind: CMD_MOVE, units: this.sel, x: spot.x, y: spot.y, mode: MOVE_FORCE }, spot, 'force');
        this.clearMode();
        return;
      case 'attackMove':
        if (enemy && have) this.attack(unit);
        else if (spot && have && !this.attackBuilding(spot)) {
          this.send({ kind: CMD_MOVE, units: this.sel, x: spot.x, y: spot.y, mode: MOVE_ATTACK }, spot, 'attack');
        }
        this.clearMode();
        return;
      case 'moveGuard':
        if ((mine || ally) && have && !this.sel.includes(unit)) {
          // Escort a friendly unit: the rules treat "attack a friend" as guard it.
          this.send({ kind: CMD_ATTACK, units: this.sel, target: unit }, this.host.unitSpot(unit), 'guard');
        } else if (spot && have) {
          this.send({ kind: CMD_MOVE, units: this.sel, x: spot.x, y: spot.y, mode: MOVE_NORMAL, thenGuard: 1 }, spot, 'guard');
        }
        this.clearMode();
        return;
      case 'queue':
        if (spot && have) this.addQueued(spot);
        return;
      default:
        break;
    }

    if (mine) {
      if (this.boardCarrier(unit)) return;
      this.select([unit]);
      this.host.sound('select');
      return;
    }
    if (spot && have && !enemy) {
      // Harvesters tapped onto a salvage field work that field.
      const field = this.host.fieldAt?.(spot) ?? -1;
      const harvesters = this.sel.filter((u) => this.host.roleOf?.(u) === 'harvester');
      if (field >= 0 && harvesters.length) {
        this.send({ kind: CMD_HARVEST, units: harvesters, target: field }, spot, 'move');
        const rest = this.sel.filter((u) => !harvesters.includes(u));
        if (rest.length) this.send({ kind: CMD_MOVE, units: rest, x: spot.x, y: spot.y, mode: MOVE_NORMAL }, spot, 'move');
        return;
      }
    }
    if (spot && !enemy && this.tapTech(spot)) return;
    if (spot && !enemy && have) {
      // Engineers tapped onto a damaged building go and repair it; soldiers with them may still go inside.
      const damaged = this.host.damagedAt?.(spot) ?? -1;
      const engineers = damaged >= 0 ? this.engineers() : [];
      if (engineers.length) {
        this.send({ kind: CMD_MEND, units: engineers, target: damaged }, spot, 'guard');
        const rest = this.sel.filter((u) => !engineers.includes(u) && this.host.soldier?.(u));
        if (rest.length && this.host.garrison?.(damaged)) this.host.send({ kind: CMD_GARRISON, units: rest, target: damaged });
        return;
      }
    }
    if (spot && !enemy) {
      // Your own building: select it (its panel shows queue, Repair and Sell).
      const own = this.host.buildingAt?.(spot) ?? -1;
      if (own >= 0 && have && this.host.repairs?.(own)) {
        // Vehicles tapped onto a repair building go there; without any, it is selected like the others.
        const vehicles = this.sel.filter((u) => this.host.vehicle?.(u));
        if (vehicles.length) {
          this.send({ kind: CMD_MOVE, units: vehicles, x: spot.x, y: spot.y, mode: MOVE_NORMAL }, spot, 'move');
          return;
        }
      }
      const garrison = own >= 0 && have ? this.host.garrison?.(own) : null;
      if (garrison) {
        // Soldiers tapped onto a Pillbox go inside, as many as there is room for.
        const soldiers = this.sel.filter((u) => this.host.soldier?.(u));
        if (soldiers.length && garrison.inside < garrison.room) {
          this.send({ kind: CMD_GARRISON, units: soldiers, target: own }, spot, 'guard');
          return;
        }
        if (soldiers.length && garrison.room > 1) this.host.say(`Full: ${garrison.inside} soldiers inside`);
      }
      if (own >= 0) {
        this.selectBuilding(own);
        this.host.sound('select');
        return;
      }
      // The ground, with a building selected: set its rally point.
      if (this.building >= 0 && !have) {
        if (this.host.trains?.(this.building)) {
          this.host.send({ kind: CMD_RALLY, units: [], target: this.building, x: spot.x, y: spot.y });
          this.host.marker(spot, 'guard');
          this.host.sound('order');
        } else {
          this.selectBuilding(-1);
        }
        return;
      }
    }
    if (enemy && have) {
      this.attack(unit);
    } else if (spot && have && this.attackBuilding(spot)) {
      // Tapped an enemy building: attack it.
    } else if (spot && have && this.host.enemyWallAt?.(spot)) {
      // Walls are obstacles, not targets.
      this.host.say('To break a wall, use Force fire');
    } else if (spot && have) {
      this.send({ kind: CMD_MOVE, units: this.sel, x: spot.x, y: spot.y, mode: MOVE_NORMAL }, spot, 'move');
    }
  }

  /** The Engineers among the units selected. */
  private engineers(): number[] {
    return this.sel.filter((u) => this.host.engineer?.(u));
  }

  /**
   * A tap on a tech building: Engineers go into one that nobody holds, and anyone else is told what it is for.
   * True when that was all; a foe's is attacked, and your own selected, as other buildings are.
   */
  private tapTech(spot: Spot): boolean {
    const tech = this.host.techAt?.(spot);
    if (!tech || tech.held === 'mine' || tech.held === 'friend') return false;
    const engineers = this.engineers();
    if (tech.held === 'nobody') {
      if (engineers.length) {
        // One is enough: the nearest goes, the rest stay with you.
        this.send({ kind: CMD_GARRISON, units: engineers, target: tech.id }, spot, 'guard');
        return true;
      }
      this.host.say(`${tech.name}: ${tech.use}. Send an Engineer in to occupy it`);
      if (this.sel.length) return false;
      this.host.sound('select');
      if (this.building >= 0) this.selectBuilding(-1);
      return true;
    }
    if (engineers.length === 0 || engineers.length < this.sel.length) return false;
    this.host.say(`Taken: attack the ${tech.name} until its Engineer leaves, then send yours in`);
    this.host.sound('cancel');
    return true;
  }

  /** Selected units tapped onto one of the player's carriers that can take them go in, as many as there is room for; false when they don't. */
  private boardCarrier(unit: number): boolean {
    const car = this.host.carrier?.(unit);
    const riders = car ? this.sel.filter((u) => this.host.rider?.(u, unit)) : [];
    if (!car || riders.length === 0) return false;
    if (car.inside >= car.room) {
      this.host.say(car.vehicles === 1 ? 'Full: it carries a vehicle' : car.vehicles ? `Full: it carries ${car.vehicles} vehicles` : `Full: ${car.inside} soldiers inside`);
      return false;
    }
    this.send({ kind: CMD_BOARD, units: riders, target: unit }, this.host.unitSpot(unit), 'guard');
    return true;
  }

  /** The selected carriers with someone in them. */
  loaded(): number[] {
    return this.sel.filter((u) => (this.host.carrier?.(u)?.inside ?? 0) > 0);
  }

  /** Unload: everyone in the selected carriers gets out. */
  getOut(): void {
    const cars = this.loaded();
    if (cars.length === 0) return;
    this.host.send({ kind: CMD_GET_OUT, units: cars });
    this.host.sound('order');
  }

  private doubleTap(sx: number, sy: number): void {
    if (this.tapMode) return;
    const unit = this.host.pick(sx, sy);
    if (unit < 0 || !this.host.isMine(unit)) return;
    const type = this.host.typeOf(unit);
    this.select(this.host.mineOnScreen().filter((u) => this.host.typeOf(u) === type));
    this.host.sound('select');
  }

  /** Sends the selection to attack the enemy building at `spot`; false when there is none. */
  private attackBuilding(spot: Spot): boolean {
    const id = this.host.enemyBuildingAt?.(spot) ?? -1;
    if (id < 0) return false;
    this.send({ kind: CMD_ATTACK, units: this.sel, building: id }, spot, 'attack');
    return true;
  }

  private attack(target: number): void {
    this.send({ kind: CMD_ATTACK, units: this.sel, target }, this.host.unitSpot(target), 'attack');
  }

  private addQueued(spot: Spot): void {
    const first = this.queued[0];
    if (first && this.queued.length >= 2 && Math.hypot(spot.x - first.x, spot.y - first.y) <= LOOP_CLOSE_DISTANCE) {
      this.sendQueue(true);
      return;
    }
    this.queued.push(spot);
    this.host.sound('order');
    this.onChange();
  }

  private sendQueue(loop: boolean): void {
    if (this.queued.length && this.sel.length) {
      const points = this.queued.flatMap((p) => [p.x, p.y]);
      this.host.send({ kind: CMD_WAYPOINTS, units: this.sel, points, mode: MOVE_NORMAL, loop: loop ? 1 : 0 });
      this.host.marker(this.queued[0]!, 'move');
      this.host.sound('order');
      if (loop) this.host.say('Patrol set');
    }
    this.clearMode();
  }

  private send(cmd: Command, spot: Spot, kind: 'move' | 'attack' | 'force' | 'guard'): void {
    this.host.send({ ...cmd, units: [...cmd.units] });
    this.host.marker(spot, kind);
    this.host.sound(kind === 'attack' || kind === 'force' ? 'attack' : 'order');
  }

  // ---- cancelling --------------------------------------------------------------

  /** Hold: drop a waiting command, or else deselect. */
  cancel(): void {
    if (this.tapMode) {
      this.clearMode();
    } else if (this.sel.length) {
      this.sel = [];
      this.onChange();
    } else if (this.building >= 0) {
      this.building = -1;
      this.onChange();
    } else {
      return;
    }
    this.host.sound('cancel');
  }

  /** Hold-tap or right click: take the unit there out of the selection, or else cancel. */
  cancelAt(sx: number, sy: number): void {
    const unit = this.host.pick(sx, sy);
    if (!this.tapMode && unit >= 0 && this.sel.includes(unit)) {
      this.sel = this.sel.filter((u) => u !== unit);
      const spot = this.host.ground(sx, sy);
      if (spot) this.host.marker(spot, 'cancel');
      this.host.sound('cancel');
      this.onChange();
      return;
    }
    this.cancel();
  }

  private clearMode(): void {
    if (this.tapMode === null && this.queued.length === 0) return;
    this.tapMode = null;
    this.queued = [];
    this.onChange();
  }

  // ---- command bar ----------------------------------------------------------

  /** A command bar button was pressed. `now` in milliseconds. */
  button(name: string, now: number): void {
    const twice = this.lastButton.name === name && now - this.lastButton.t <= BUTTON_DOUBLE_MS;
    this.lastButton = { name, t: twice ? -1e9 : now };

    switch (name) {
      case 'ability':
        this.useAbility();
        return;
      case 'guard':
      case 'stop':
      case 'scatter': {
        if (!this.needSelection()) return;
        const kind = name === 'guard' ? CMD_GUARD : name === 'stop' ? CMD_STOP : CMD_SCATTER;
        this.clearMode();
        this.host.send({ kind, units: [...this.sel] });
        this.host.sound('order');
        return;
      }
      case 'attackMove':
      case 'forceMove':
      case 'forceFire':
      case 'moveGuard':
        if (this.tapMode === name) {
          this.clearMode();
          return;
        }
        if (!this.needSelection()) return;
        this.tapMode = name;
        this.queued = [];
        this.onChange();
        return;
      case 'queue':
        if (this.tapMode === 'queue') {
          this.sendQueue(false);
          return;
        }
        if (!this.needSelection()) return;
        this.tapMode = 'queue';
        this.queued = [];
        this.host.say('Tap stops; tap the first stop to patrol, or Queue moves to send');
        this.onChange();
        return;
      case 'sameType': {
        if (!this.needSelection()) return;
        const types = new Set(this.sel.map((u) => this.host.typeOf(u)));
        const pool = twice ? this.host.allMine() : this.host.mineOnScreen();
        this.select(pool.filter((u) => types.has(this.host.typeOf(u))));
        this.host.sound('select');
        return;
      }
      case 'allOnScreen':
        this.select(twice ? this.host.allMine() : this.host.mineOnScreen());
        this.host.sound('select');
        return;
      case 'nextUnit': {
        const mine = this.host.allMine();
        if (mine.length === 0) return;
        const after = mine.find((u) => u > this.nextCursor) ?? mine[0]!;
        this.nextCursor = after;
        this.select([after]);
        this.host.lookAt(this.host.unitSpot(after));
        this.host.sound('select');
        return;
      }
      case 'home':
        this.host.lookAt(this.host.home());
        return;
      case 'lastAlert':
        if (this.alert) this.host.lookAt(this.alert);
        else this.host.say('No alerts yet');
        return;
      default:
        return;
    }
  }

  /** What the Ability button does for the selection, or null for nothing. */
  ability(): AbilityButton | null {
    if (this.building >= 0) {
      const wait = this.host.surgeWait?.(this.building) ?? null;
      if (wait !== null) return { label: 'Surge', ready: wait === 0, wait };
      const strike = this.host.strikeWait?.(this.building) ?? null;
      if (strike !== null) return { label: 'Strike', ready: strike === 0, wait: strike };
      const g = this.host.garrison?.(this.building);
      return g ? { label: 'Unload', ready: g.inside > 0, wait: 0 } : null;
    }
    const able = this.sel.filter((u) => this.host.abilityOf?.(u));
    if (able.length === 0) return null;
    const kinds = new Set(able.map((u) => this.host.abilityOf!(u)));
    const kind = kinds.size === 1 ? [...kinds][0]! : '';
    const label =
      kind === 'digIn'
        ? able.every((u) => this.host.dugIn?.(u))
          ? 'Get up'
          : 'Dig in'
        : kind === 'charge'
          ? 'Charge'
          : kind === 'overdrive'
            ? 'Overdrive'
            : kind === 'stim'
              ? 'Stim'
              : kind === 'gasTrail'
                ? 'Gas trail'
                : kind === 'emp'
                  ? 'Pulse'
                  : kind === 'dropPillbox'
                    ? 'Pillbox'
                    : kind === 'burrow'
                      ? 'Burrow'
                      : kind === 'leap'
                        ? 'Leap'
                        : 'Ability';
    const waits = able.map((u) => this.host.abilityWait?.(u) ?? 0).filter((w) => w >= 0);
    const wait = waits.length ? Math.min(...waits) : 0;
    return { label, ready: waits.length > 0 && wait === 0, wait };
  }

  private useAbility(): void {
    if (this.tapMode === 'ability') {
      this.clearMode();
      return;
    }
    const a = this.ability();
    if (!a) {
      this.host.say(this.sel.length ? 'These units have no ability' : 'Select units first');
      return;
    }
    if (!a.ready) {
      if (a.label === 'Unload') this.host.say('Nobody is inside. Select soldiers, then tap the building');
      else if (a.label === 'Charge') this.host.say(a.wait > 0 ? 'The next charge is not ready' : 'No enemy building near enough');
      else if (a.label === 'Pillbox') this.host.say('Fly it to a Helipad for the next Pillbox');
      else this.host.say(a.wait > 0 ? 'Not ready yet' : 'Too damaged for that');
      this.host.sound('cancel');
      return;
    }
    this.clearMode();
    if (this.building >= 0 && a.label === 'Strike') {
      this.host.aimStrike?.(this.building);
      return;
    }
    if (this.building < 0 && this.sel.some((u) => AIMED.has(this.host.abilityOf?.(u) ?? ''))) {
      this.tapMode = 'ability';
      this.host.say(a.label === 'Burrow' ? 'Tap where it comes up' : 'Tap where it goes');
      this.onChange();
      return;
    }
    if (this.building >= 0) this.host.send({ kind: a.label === 'Surge' ? CMD_ABILITY : CMD_UNLOAD, units: [], target: this.building });
    else this.host.send({ kind: CMD_ABILITY, units: this.sel.filter((u) => this.host.abilityOf?.(u)) });
    this.host.sound('order');
  }

  private needSelection(): boolean {
    if (this.sel.length) return true;
    this.host.say('Select units first');
    return false;
  }

  // ---- groups ------------------------------------------------------------------

  /** Hold a number: the selection becomes that group. */
  assignGroup(n: number): void {
    const g = this.groups[n];
    if (!g) return;
    g.length = 0;
    g.push(...this.sel);
    this.host.sound('group');
    this.host.say(this.sel.length ? `Group ${n + 1}: ${this.sel.length} units` : `Group ${n + 1} cleared`);
    this.onChange();
  }

  /** Tap a number: select that group's living units. */
  selectGroup(n: number): void {
    const g = this.groups[n];
    if (!g) return;
    this.select(g.filter((u) => this.host.isAlive(u)));
    if (this.sel.length) this.host.sound('select');
  }

  /** Tap a number twice: also look at the group. */
  jumpToGroup(n: number): void {
    const alive = (this.groups[n] ?? []).filter((u) => this.host.isAlive(u));
    if (alive.length === 0) return;
    let x = 0;
    let y = 0;
    for (const u of alive) {
      const s = this.host.unitSpot(u);
      x += s.x;
      y += s.y;
    }
    this.host.lookAt({ x: Math.round(x / alive.length), y: Math.round(y / alive.length) });
  }

  groupSize(n: number): number {
    return (this.groups[n] ?? []).filter((u) => this.host.isAlive(u)).length;
  }

  /** True while exactly that group's living units are selected (the button shows green). */
  groupSelected(n: number): boolean {
    const alive = (this.groups[n] ?? []).filter((u) => this.host.isAlive(u));
    return alive.length > 0 && alive.length === this.sel.length && alive.every((u) => this.sel.includes(u));
  }

  // ---- alerts --------------------------------------------------------------------

  /** One of the player's units was hit at a spot. */
  attacked(spot: Spot, now: number): void {
    this.alert = spot;
    if (now - this.lastAlertToast >= ALERT_TOAST_MS) {
      this.lastAlertToast = now;
      this.host.say('Your units are under attack');
      this.onChange();
    }
  }
}
