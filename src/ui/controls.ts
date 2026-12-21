import {
  CMD_ATTACK,
  CMD_BUILD,
  CMD_FORCE_FIRE,
  CMD_HARVEST,
  CMD_GUARD,
  CMD_MOVE,
  CMD_SCATTER,
  CMD_STOP,
  CMD_WAYPOINTS,
  MOVE_ATTACK,
  MOVE_FORCE,
  MOVE_NORMAL,
  type Command,
} from '../sim/commands';
import type { GestureEvent } from './gestures/recognizer';
import { BUILDINGS } from '../sim/catalog';
import { PLACE_MESSAGES, PLACE_OK } from '../sim/placement';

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
  sound(kind: 'select' | 'order' | 'cancel' | 'group'): void;

  // Match mode only (base building). Leave out for the tank tests.
  /** 'tank', 'builder' or 'harvester'. */
  roleOf?(unit: number): string;
  /** PLACE_OK, or why the player's building `type` can't go at tile (tx, ty). */
  canPlace?(type: number, tx: number, ty: number): number;
  /** Shows the see-through building while placing, or hides it with null. */
  showGhost?(ghost: Placement | null): void;
  /** The player's unfinished building site at a ground spot, or -1. */
  siteAt?(spot: Spot): number;
  /** The salvage field at a ground spot, or -1. */
  fieldAt?(spot: Spot): number;
}

/** A building being placed: its type, top-left tile, and whether it fits there. */
export interface Placement {
  type: number;
  tx: number;
  ty: number;
  ok: boolean;
}

/** Commands that wait for the next tap, plus Queue moves which stays on. */
export type TapMode = 'attackMove' | 'forceMove' | 'forceFire' | 'moveGuard' | 'queue';

export const GROUP_COUNT = 9;
/** Two presses of Same type or All on screen within this time select the whole map. */
export const BUTTON_DOUBLE_MS = 450;
/** A queued stop this close to the first one closes the loop (patrol). Sub-tiles. */
export const LOOP_CLOSE_DISTANCE = 2048;
/** The most units selected at once (the owner's choice, so big groups stay manageable). */
export const MAX_SELECTION = 60;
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
  /** The most units selected at once; a test may lower it. */
  maxSelection = MAX_SELECTION;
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

  /** The building being placed, or null. */
  get placement(): Placement | null {
    return this.placing;
  }

  // ---- placing buildings (match mode) ---------------------------------------------

  /** Starts placing `type`, centred on the ground spot `at` (the middle of the screen). */
  startPlacing(type: number, at: Spot): void {
    if (!BUILDINGS[type]) return;
    this.clearMode();
    this.placing = { type, tx: 0, ty: 0, ok: false };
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
              p.tx = cx + dx;
              p.ty = cy + dy;
              p.ok = true;
              this.host.showGhost?.({ ...p });
              this.onChange();
              break search;
            }
          }
        }
      }
    }
    this.host.say('Drag or tap to move it, then tap Place. Hold to cancel.');
  }

  /** Centres the building being placed on a ground spot, snapped to whole tiles. */
  movePlacement(at: Spot): void {
    const p = this.placing;
    if (!p) return;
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
    const ok = (this.host.canPlace?.(p.type, p.tx, p.ty) ?? PLACE_OK) === PLACE_OK;
    if (ok !== p.ok) {
      p.ok = ok;
      this.host.showGhost?.({ ...p });
      this.onChange();
    }
  }

  /** Place: sends the builders, or says why it can't go there. Returns true when sent. */
  confirmPlacement(): boolean {
    const p = this.placing;
    if (!p) return false;
    const why = this.host.canPlace?.(p.type, p.tx, p.ty) ?? PLACE_OK;
    if (why !== PLACE_OK) {
      this.host.say(PLACE_MESSAGES[why] ?? 'It cannot go there');
      this.host.sound('cancel');
      return false;
    }
    const builders = this.sel.filter((u) => this.host.roleOf?.(u) === 'builder');
    this.host.send({ kind: CMD_BUILD, units: builders, building: p.type, x: p.tx, y: p.ty });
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
        if (spot) this.movePlacement(spot);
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

  /**
   * Selects the player's living units among `units`. Past the limit it keeps the
   * ones nearest the middle of the lot, so a box or a group stays in one piece.
   */
  select(units: readonly number[]): void {
    let pool = [...new Set(units)].filter((u) => this.host.isMine(u) && this.host.isAlive(u));
    if (pool.length > this.maxSelection) {
      const spots = new Map(pool.map((u) => [u, this.host.unitSpot(u)]));
      let cx = 0;
      let cy = 0;
      for (const p of spots.values()) {
        cx += p.x;
        cy += p.y;
      }
      cx /= pool.length;
      cy /= pool.length;
      const far = (u: number) => {
        const p = spots.get(u)!;
        return (p.x - cx) ** 2 + (p.y - cy) ** 2;
      };
      const total = pool.length;
      pool = pool.sort((a, b) => far(a) - far(b) || a - b).slice(0, this.maxSelection);
      this.host.say(`${this.maxSelection} of ${total} units selected (the most at once)`);
    }
    this.sel = pool.sort((a, b) => a - b);
    if (this.sel.length === 0) this.clearMode();
    this.onChange();
  }

  reset(): void {
    this.placing = null;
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
    const enemy = unit >= 0 && !mine;
    const have = this.sel.length > 0;

    switch (this.tapMode) {
      case 'forceFire':
        if (spot && have) {
          const at = enemy || mine ? this.host.unitSpot(unit) : spot;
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
        else if (spot && have) this.send({ kind: CMD_MOVE, units: this.sel, x: spot.x, y: spot.y, mode: MOVE_ATTACK }, spot, 'attack');
        this.clearMode();
        return;
      case 'moveGuard':
        if (mine && have && !this.sel.includes(unit)) {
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
      this.select([unit]);
      this.host.sound('select');
      return;
    }
    if (spot && have && !enemy) {
      // Builders tapped onto their own unfinished site join the work.
      const site = this.host.siteAt?.(spot) ?? -1;
      const builders = this.sel.filter((u) => this.host.roleOf?.(u) === 'builder');
      if (site >= 0 && builders.length) {
        this.send({ kind: CMD_BUILD, units: builders, target: site }, spot, 'guard');
        return;
      }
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
    if (enemy && have) {
      this.attack(unit);
    } else if (spot && have) {
      this.send({ kind: CMD_MOVE, units: this.sel, x: spot.x, y: spot.y, mode: MOVE_NORMAL }, spot, 'move');
    }
  }

  private doubleTap(sx: number, sy: number): void {
    if (this.tapMode) return;
    const unit = this.host.pick(sx, sy);
    if (unit < 0 || !this.host.isMine(unit)) return;
    const type = this.host.typeOf(unit);
    this.select(this.host.mineOnScreen().filter((u) => this.host.typeOf(u) === type));
    this.host.sound('select');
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
    this.host.sound('order');
  }

  // ---- cancelling --------------------------------------------------------------

  /** Hold: drop a waiting command, or else deselect. */
  cancel(): void {
    if (this.tapMode) {
      this.clearMode();
    } else if (this.sel.length) {
      this.sel = [];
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
