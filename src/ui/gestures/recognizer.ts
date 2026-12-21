/**
 * Turns raw pointer input into game gestures. Pure logic: no DOM, no timers.
 * Feed it pointer events and call update(now) every frame; each call returns
 * the gestures it recognised. Positions are CSS points, times are milliseconds.
 *
 * Rules (docs/02-DEVELOPMENT-PLAN.md, "Gestures"):
 * - One finger that lifts before moving `dragThreshold` is a tap.
 *   A second tap within `doubleTapMs` and `doubleTapDistance` is also a double-tap.
 * - One finger that moves `dragThreshold` draws a selection box.
 * - One finger held still for `holdMs` fills a ring (shown from `holdRingDelayMs` on);
 *   lifting it then is a hold (deselect or cancel). Sliding away after the ring fills
 *   calls the hold off. The hold acts on lifting, not when the ring fills, so there
 *   is time for a hold-tap.
 * - Hold one finger still, then tap with a second: a hold-tap at the second finger.
 *   The held finger then no longer holds, but can hold-tap again.
 * - Two or three fingers move the camera. With two, zoom starts only once the gap
 *   changes by `pinchThreshold` from where the fingers landed, and is then measured
 *   from the gap at that moment, so the view never jumps. Three fingers never zoom.
 * - A second finger during a box cancels the box and starts the camera.
 * - After a camera gesture nothing else happens until every finger has lifted.
 * - Mouse: left button as one finger, right button cancels, the wheel zooms.
 */

export interface GestureOptions {
  dragThreshold: number;
  doubleTapMs: number;
  doubleTapDistance: number;
  holdMs: number;
  holdRingDelayMs: number;
  /** The first finger must be down this long for a second finger to count as a hold-tap. */
  holdTapMinMs: number;
  /** The second finger of a hold-tap must lift within this time. */
  holdTapMaxMs: number;
  pinchThreshold: number;
}

export const DEFAULT_GESTURE_OPTIONS: GestureOptions = {
  dragThreshold: 10,
  doubleTapMs: 300,
  doubleTapDistance: 20,
  holdMs: 500,
  holdRingDelayMs: 150,
  holdTapMinMs: 200,
  holdTapMaxMs: 300,
  pinchThreshold: 0.1,
};

export interface PointerInput {
  id: number;
  x: number;
  y: number;
  t: number;
  /** 'mouse', 'touch' or 'pen'. */
  type?: string;
  /** Mouse button: 0 left, 2 right. */
  button?: number;
}

export type GestureEvent =
  | { kind: 'tap'; x: number; y: number }
  | { kind: 'doubleTap'; x: number; y: number }
  | { kind: 'boxStart' | 'boxMove' | 'boxEnd'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'boxCancel' }
  | { kind: 'holdProgress'; x: number; y: number; progress: number }
  | { kind: 'holdEnd' }
  /** The ring is full: lifting the finger now gives a hold. */
  | { kind: 'holdReady'; x: number; y: number }
  | { kind: 'hold'; x: number; y: number }
  | { kind: 'holdTap'; x: number; y: number }
  /** Move the camera: the ground under (x - dx, y - dy) should now sit under (x, y),
   * then zoom by `scale` about (x, y). */
  | { kind: 'camera'; x: number; y: number; dx: number; dy: number; scale: number }
  | { kind: 'cameraStart' }
  | { kind: 'cameraEnd' }
  | { kind: 'cancel'; x: number; y: number }
  | { kind: 'zoom'; x: number; y: number; scale: number };

type State = 'idle' | 'pending' | 'box' | 'holdTap' | 'camera' | 'ignore';

interface Finger {
  id: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  t0: number;
}

export class GestureRecognizer {
  readonly options: GestureOptions;
  private state: State = 'idle';
  private fingers = new Map<number, Finger>();
  /** Ids in landing order. */
  private order: number[] = [];
  /** The ring is full: lifting gives a hold. */
  private armed = false;
  /** This touch can no longer tap, box or hold (it hold-tapped or slid off a full ring). */
  private spent = false;
  private ringShown = false;
  private lastTap: { x: number; y: number; t: number } | null = null;
  // Camera tracking.
  private cx = 0;
  private cy = 0;
  private gap0 = 0;
  private gapPrev = 0;
  private zooming = false;

  constructor(options: Partial<GestureOptions> = {}) {
    this.options = { ...DEFAULT_GESTURE_OPTIONS, ...options };
  }

  get current(): State {
    return this.state;
  }

  get pointerCount(): number {
    return this.fingers.size;
  }

  down(p: PointerInput): GestureEvent[] {
    const out: GestureEvent[] = [];
    if (p.type === 'mouse' && p.button !== undefined && p.button !== 0) {
      if (p.button === 2 && this.fingers.size === 0) out.push({ kind: 'cancel', x: p.x, y: p.y });
      return out;
    }
    if (this.fingers.has(p.id)) return out;
    const f: Finger = { id: p.id, x: p.x, y: p.y, sx: p.x, sy: p.y, t0: p.t };
    this.fingers.set(p.id, f);
    this.order.push(p.id);

    switch (this.state) {
      case 'idle':
        this.state = 'pending';
        this.armed = false;
        this.spent = false;
        this.ringShown = false;
        break;
      case 'pending': {
        const first = this.first();
        this.hideRing(out);
        if (p.t - first.t0 >= this.options.holdTapMinMs && !this.moved(first)) {
          this.state = 'holdTap';
        } else {
          this.startCamera(out);
        }
        break;
      }
      case 'box':
        out.push({ kind: 'boxCancel' });
        this.startCamera(out);
        break;
      case 'holdTap':
        this.startCamera(out);
        break;
      case 'camera':
        this.rebase();
        break;
      case 'ignore':
        break;
    }
    return out;
  }

  move(p: PointerInput): GestureEvent[] {
    const out: GestureEvent[] = [];
    const f = this.fingers.get(p.id);
    if (!f) return out;
    f.x = p.x;
    f.y = p.y;

    switch (this.state) {
      case 'pending':
        if (this.spent || !this.moved(f)) break;
        this.hideRing(out);
        if (this.armed) {
          // Sliding off a full ring calls the hold off.
          this.armed = false;
          this.spent = true;
        } else {
          this.state = 'box';
          out.push({ kind: 'boxStart', ...this.box(f) });
        }
        break;
      case 'box':
        out.push({ kind: 'boxMove', ...this.box(f) });
        break;
      case 'holdTap':
        if (this.anyMoved()) this.startCamera(out);
        else this.checkHoldTapTimeout(p.t, out);
        break;
      case 'camera':
        this.cameraMove(out);
        break;
      default:
        break;
    }
    return out;
  }

  up(p: PointerInput): GestureEvent[] {
    const out: GestureEvent[] = [];
    if (p.type === 'mouse' && p.button !== undefined && p.button !== 0 && !this.fingers.has(p.id)) {
      return out;
    }
    const f = this.fingers.get(p.id);
    if (!f) return out;
    f.x = p.x;
    f.y = p.y;

    switch (this.state) {
      case 'pending':
        this.hideRing(out);
        if (this.armed) out.push({ kind: 'hold', x: f.sx, y: f.sy });
        else if (!this.spent) {
          if (this.moved(f)) out.push({ kind: 'boxEnd', ...this.box(f) });
          else this.tap(f.sx, f.sy, p.t, out);
        }
        break;
      case 'box':
        out.push({ kind: 'boxEnd', ...this.box(f) });
        break;
      case 'holdTap': {
        const first = this.first();
        if (f.id === first.id) {
          // The held finger lifted first: neither a hold-tap nor a camera move.
          this.state = 'ignore';
        } else if (p.t - f.t0 <= this.options.holdTapMaxMs && !this.anyMoved()) {
          out.push({ kind: 'holdTap', x: f.sx, y: f.sy });
          // The held finger stays down and can hold-tap again, but no longer holds.
          this.armed = false;
          this.spent = true;
          this.state = 'pending';
        } else {
          this.state = 'ignore';
        }
        break;
      }
      case 'camera':
        break;
      default:
        break;
    }
    this.remove(p.id);

    if (this.state === 'camera') {
      if (this.fingers.size === 0) out.push({ kind: 'cameraEnd' });
      else this.rebase();
    }
    if (this.fingers.size === 0) this.state = 'idle';
    return out;
  }

  /** A pointer was taken away by the system (pointercancel). Nothing is ordered. */
  cancel(p: PointerInput): GestureEvent[] {
    const out: GestureEvent[] = [];
    if (!this.fingers.has(p.id)) return out;
    if (this.state === 'box') out.push({ kind: 'boxCancel' });
    if (this.state === 'camera') out.push({ kind: 'cameraEnd' });
    this.hideRing(out);
    this.remove(p.id);
    this.state = this.fingers.size === 0 ? 'idle' : 'ignore';
    return out;
  }

  /** Mouse wheel: deltaY in pixels, positive scrolls down (zooms out). */
  wheel(x: number, y: number, deltaY: number): GestureEvent[] {
    const d = Math.max(-200, Math.min(200, deltaY));
    return [{ kind: 'zoom', x, y, scale: Math.exp(-d * 0.002) }];
  }

  /** Call every frame: runs the hold timer and ring. */
  update(t: number): GestureEvent[] {
    const out: GestureEvent[] = [];
    if (this.state === 'pending' && !this.spent && !this.armed && this.fingers.size === 1) {
      const f = this.first();
      const held = t - f.t0;
      if (held >= this.options.holdMs) {
        this.armed = true;
        this.ringShown = true;
        out.push({ kind: 'holdProgress', x: f.sx, y: f.sy, progress: 1 });
        out.push({ kind: 'holdReady', x: f.sx, y: f.sy });
      } else if (held >= this.options.holdRingDelayMs) {
        this.ringShown = true;
        out.push({ kind: 'holdProgress', x: f.sx, y: f.sy, progress: held / this.options.holdMs });
      }
    } else if (this.state === 'holdTap') {
      this.checkHoldTapTimeout(t, out);
    }
    return out;
  }

  /** Drops everything (for example when the app is hidden). */
  reset(): GestureEvent[] {
    const out: GestureEvent[] = [];
    if (this.state === 'box') out.push({ kind: 'boxCancel' });
    if (this.state === 'camera') out.push({ kind: 'cameraEnd' });
    this.hideRing(out);
    this.fingers.clear();
    this.order = [];
    this.state = 'idle';
    this.lastTap = null;
    return out;
  }

  private tap(x: number, y: number, t: number, out: GestureEvent[]): void {
    out.push({ kind: 'tap', x, y });
    const last = this.lastTap;
    if (
      last &&
      t - last.t <= this.options.doubleTapMs &&
      Math.hypot(x - last.x, y - last.y) <= this.options.doubleTapDistance
    ) {
      out.push({ kind: 'doubleTap', x, y });
      this.lastTap = null;
    } else {
      this.lastTap = { x, y, t };
    }
  }

  private checkHoldTapTimeout(t: number, out: GestureEvent[]): void {
    const id = this.order[1];
    const second = id === undefined ? undefined : this.fingers.get(id);
    if (second && t - second.t0 > this.options.holdTapMaxMs) this.startCamera(out);
  }

  private startCamera(out: GestureEvent[]): void {
    this.state = 'camera';
    this.lastTap = null;
    out.push({ kind: 'cameraStart' });
    this.rebase();
  }

  /** Measures again from the fingers as they are now, so adding or lifting one never jumps. */
  private rebase(): void {
    const [x, y] = this.centroid();
    this.cx = x;
    this.cy = y;
    this.gap0 = this.gap();
    this.gapPrev = this.gap0;
    this.zooming = false;
  }

  private cameraMove(out: GestureEvent[]): void {
    const [x, y] = this.centroid();
    const dx = x - this.cx;
    const dy = y - this.cy;
    let scale = 1;
    if (this.fingers.size === 2 && this.gap0 > 0) {
      const gap = this.gap();
      if (!this.zooming && Math.abs(gap / this.gap0 - 1) > this.options.pinchThreshold) {
        this.zooming = true;
        this.gapPrev = gap;
      } else if (this.zooming && this.gapPrev > 0) {
        scale = gap / this.gapPrev;
        this.gapPrev = gap;
      }
    }
    this.cx = x;
    this.cy = y;
    if (dx !== 0 || dy !== 0 || scale !== 1) out.push({ kind: 'camera', x, y, dx, dy, scale });
  }

  private hideRing(out: GestureEvent[]): void {
    if (this.ringShown) {
      this.ringShown = false;
      out.push({ kind: 'holdEnd' });
    }
  }

  private first(): Finger {
    return this.fingers.get(this.order[0] ?? -1)!;
  }

  private moved(f: Finger): boolean {
    return Math.hypot(f.x - f.sx, f.y - f.sy) >= this.options.dragThreshold;
  }

  private anyMoved(): boolean {
    for (const f of this.fingers.values()) if (this.moved(f)) return true;
    return false;
  }

  private box(f: Finger): { x0: number; y0: number; x1: number; y1: number } {
    return { x0: f.sx, y0: f.sy, x1: f.x, y1: f.y };
  }

  private centroid(): [number, number] {
    let x = 0;
    let y = 0;
    for (const f of this.fingers.values()) {
      x += f.x;
      y += f.y;
    }
    const n = Math.max(1, this.fingers.size);
    return [x / n, y / n];
  }

  /** Distance between the first two fingers, or 0 unless exactly two are down. */
  private gap(): number {
    if (this.fingers.size !== 2) return 0;
    const [a, b] = [...this.fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private remove(id: number): void {
    this.fingers.delete(id);
    this.order = this.order.filter((o) => o !== id);
  }
}
