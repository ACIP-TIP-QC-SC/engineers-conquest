import { describe, expect, it } from 'vitest';
import { GestureRecognizer, type GestureEvent } from '../../src/ui/gestures/recognizer';

/** Small script runner: each call returns the kinds of gestures produced. */
function make() {
  const g = new GestureRecognizer();
  const log: GestureEvent[] = [];
  const keep = (e: GestureEvent[]) => {
    log.push(...e);
    return e;
  };
  return {
    g,
    log,
    down: (id: number, x: number, y: number, t: number, extra = {}) => keep(g.down({ id, x, y, t, ...extra })),
    move: (id: number, x: number, y: number, t: number) => keep(g.move({ id, x, y, t })),
    up: (id: number, x: number, y: number, t: number, extra = {}) => keep(g.up({ id, x, y, t, ...extra })),
    tick: (t: number) => keep(g.update(t)),
    kinds: () => log.map((e) => e.kind),
  };
}

const orders = new Set(['tap', 'doubleTap', 'boxEnd', 'hold', 'holdTap']);

describe('one finger', () => {
  it('a short touch that barely moves is a tap at the landing spot', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.move(1, 105, 104, 50);
    s.tick(80);
    expect(s.up(1, 106, 105, 100)).toEqual([{ kind: 'tap', x: 100, y: 100 }]);
  });

  it('two taps within 300 ms and 20 points also make a double-tap', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.up(1, 100, 100, 60);
    s.down(2, 112, 108, 250);
    expect(s.up(2, 112, 108, 290).map((e) => e.kind)).toEqual(['tap', 'doubleTap']);
  });

  it('taps too far apart in time or space are two single taps', () => {
    const late = make();
    late.down(1, 100, 100, 0);
    late.up(1, 100, 100, 50);
    late.down(2, 100, 100, 400);
    late.up(2, 100, 100, 450);
    expect(late.kinds()).toEqual(['tap', 'tap']);

    const far = make();
    far.down(1, 100, 100, 0);
    far.up(1, 100, 100, 50);
    far.down(2, 130, 100, 150);
    far.up(2, 130, 100, 200);
    expect(far.kinds()).toEqual(['tap', 'tap']);
  });

  it('a third quick tap starts a new pair rather than a second double-tap', () => {
    const s = make();
    for (let i = 0; i < 3; i++) {
      s.down(i, 100, 100, i * 100);
      s.up(i, 100, 100, i * 100 + 40);
    }
    expect(s.kinds()).toEqual(['tap', 'tap', 'doubleTap', 'tap']);
  });

  it('moving 10 points turns the touch into a selection box', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    expect(s.move(1, 109, 100, 30)).toEqual([]);
    expect(s.move(1, 110, 100, 40)).toEqual([{ kind: 'boxStart', x0: 100, y0: 100, x1: 110, y1: 100 }]);
    expect(s.move(1, 160, 140, 80)[0]?.kind).toBe('boxMove');
    expect(s.up(1, 170, 150, 120)).toEqual([{ kind: 'boxEnd', x0: 100, y0: 100, x1: 170, y1: 150 }]);
    expect(s.kinds()).not.toContain('tap');
  });

  it('holding still for 500 ms fills a ring; lifting then holds', () => {
    const s = make();
    s.down(1, 200, 200, 0);
    expect(s.tick(100)).toEqual([]); // no ring flash on a quick tap
    const ring = s.tick(250);
    expect(ring).toEqual([{ kind: 'holdProgress', x: 200, y: 200, progress: 0.5 }]);
    expect(s.tick(500)).toEqual([
      { kind: 'holdProgress', x: 200, y: 200, progress: 1 },
      { kind: 'holdReady', x: 200, y: 200 },
    ]);
    expect(s.tick(900)).toEqual([]); // the full ring waits for the finger to lift
    expect(s.up(1, 200, 200, 1000)).toEqual([{ kind: 'holdEnd' }, { kind: 'hold', x: 200, y: 200 }]);
    expect(s.kinds()).not.toContain('tap');
  });

  it('sliding away after the ring fills calls the hold off', () => {
    const s = make();
    s.down(1, 200, 200, 0);
    s.tick(500);
    expect(s.move(1, 300, 300, 600)).toEqual([{ kind: 'holdEnd' }]);
    s.up(1, 300, 300, 650);
    expect(s.kinds().some((k) => orders.has(k) || k === 'boxStart')).toBe(false);
  });

  it('lifting before 500 ms hides the ring and taps', () => {
    const s = make();
    s.down(1, 200, 200, 0);
    s.tick(300);
    expect(s.up(1, 200, 200, 350).map((e) => e.kind)).toEqual(['holdEnd', 'tap']);
  });

  it('starting a box hides the hold ring', () => {
    const s = make();
    s.down(1, 200, 200, 0);
    s.tick(300);
    expect(s.move(1, 230, 200, 320).map((e) => e.kind)).toEqual(['holdEnd', 'boxStart']);
    s.tick(600);
    expect(s.kinds()).not.toContain('hold');
  });
});

describe('hold one finger, tap with a second', () => {
  it('gives a hold-tap at the second finger and no hold', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.tick(250);
    s.down(2, 400, 300, 300);
    expect(s.up(2, 401, 300, 400)).toEqual([{ kind: 'holdTap', x: 400, y: 300 }]);
    s.tick(800);
    s.up(1, 100, 100, 900);
    expect(s.kinds()).toEqual(['holdProgress', 'holdEnd', 'holdTap']);
  });

  it('works after the ring has filled, and the hold is then called off', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.tick(600); // ring full
    s.down(2, 400, 300, 900);
    expect(s.up(2, 400, 300, 1000)).toEqual([{ kind: 'holdTap', x: 400, y: 300 }]);
    s.tick(1500);
    s.up(1, 100, 100, 1600);
    expect(s.kinds().filter((k) => orders.has(k))).toEqual(['holdTap']);
  });

  it('can hold-tap several spots with the same held finger', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 400, 300, 300);
    s.up(2, 400, 300, 350);
    s.down(3, 500, 300, 500);
    s.up(3, 500, 300, 560);
    expect(s.log.filter((e) => e.kind === 'holdTap')).toEqual([
      { kind: 'holdTap', x: 400, y: 300 },
      { kind: 'holdTap', x: 500, y: 300 },
    ]);
  });

  it('two fingers landing together are a camera move, not a hold-tap', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 200, 100, 40);
    s.up(2, 200, 100, 120);
    s.up(1, 100, 100, 130);
    expect(s.kinds()).toEqual(['cameraStart', 'cameraEnd']);
  });

  it('a second finger that stays down too long becomes a camera move', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 400, 300, 300);
    s.tick(700);
    s.up(2, 400, 300, 750);
    s.up(1, 100, 100, 800);
    expect(s.kinds()).toEqual(['cameraStart', 'cameraEnd']);
  });

  it('a second finger that slides becomes a camera move', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 400, 300, 300);
    s.move(2, 420, 300, 330);
    s.up(2, 420, 300, 350);
    expect(s.kinds()).not.toContain('holdTap');
    expect(s.kinds()[0]).toBe('cameraStart');
  });
});

describe('camera', () => {
  it('two fingers moving together pan without zooming', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 300, 100, 10);
    s.move(1, 100, 150, 30);
    const e = s.move(2, 300, 150, 30);
    expect(e).toEqual([{ kind: 'camera', x: 200, y: 150, dx: 0, dy: 25, scale: 1 }]);
    expect(s.log.filter((x) => x.kind === 'camera').every((x) => x.kind === 'camera' && x.scale === 1)).toBe(true);
  });

  it('a scroll with a gap change under 10% never zooms', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 300, 100, 10); // gap 200
    for (let i = 1; i <= 20; i++) {
      s.move(1, 100 - i * 0.9, 100 + i * 10, 10 + i * 16); // gap drifts to 218 (9%)
      s.move(2, 300, 100 + i * 10, 10 + i * 16);
    }
    const scales = s.log.flatMap((e) => (e.kind === 'camera' ? [e.scale] : []));
    expect(scales.length).toBeGreaterThan(0);
    expect(scales.every((v) => v === 1)).toBe(true);
  });

  it('pinch starts after a 10% gap change and is measured from there, so the view never jumps', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 300, 100, 10); // gap 200
    // Gap 219 is 9.5% wider: still only a pan.
    expect(s.move(2, 319, 100, 20)).toEqual([{ kind: 'camera', x: 209.5, y: 100, dx: 9.5, dy: 0, scale: 1 }]);
    const [e] = s.move(2, 342, 100, 30); // gap 242 is past 10%: zoom starts, measured from 242
    expect(e?.kind === 'camera' && e.scale).toBe(1);
    const [z] = s.move(2, 342 + 242, 100, 40); // gap doubles from the rebased gap
    expect(z?.kind === 'camera' && z.scale).toBeCloseTo(2, 6);
  });

  it('three fingers pan and never zoom', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 300, 100, 5);
    s.down(3, 200, 300, 10);
    s.move(1, 0, 0, 30); // spreads them a lot
    s.move(2, 400, 0, 30);
    s.move(3, 200, 450, 30);
    const cams = s.log.filter((e) => e.kind === 'camera');
    expect(cams.length).toBe(3);
    expect(cams.every((e) => e.kind === 'camera' && e.scale === 1)).toBe(true);
  });

  it('adding or lifting a finger does not jump the camera', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 300, 100, 5);
    s.down(3, 200, 400, 10); // centroid jumps from (200,100) to (200,200)
    s.up(3, 200, 400, 20);
    s.move(1, 100, 110, 30);
    const cams = s.log.filter((e) => e.kind === 'camera');
    expect(cams).toEqual([{ kind: 'camera', x: 200, y: 105, dx: 0, dy: 5, scale: 1 }]);
  });

  it('a second finger during a box cancels the box and moves the camera', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.move(1, 150, 150, 50);
    expect(s.down(2, 400, 150, 80).map((e) => e.kind)).toEqual(['boxCancel', 'cameraStart']);
    s.move(2, 400, 200, 100);
    s.up(1, 150, 150, 150);
    s.up(2, 400, 200, 160);
    expect(s.kinds()).not.toContain('boxEnd');
  });

  it('lifting fingers after a camera move never gives an order', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.down(2, 300, 100, 10);
    s.move(2, 300, 200, 30);
    s.up(2, 300, 200, 40);
    s.tick(900); // the remaining finger is held long and still
    s.move(1, 100, 180, 950); // and drags
    s.up(1, 100, 180, 1000);
    expect(s.kinds().some((k) => orders.has(k))).toBe(false);
    expect(s.kinds().at(-1)).toBe('cameraEnd');
  });

  it('a quick tap right after a camera move is not a double-tap', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.up(1, 100, 100, 40);
    s.down(2, 100, 100, 60);
    s.down(3, 200, 100, 70);
    s.up(2, 100, 100, 90);
    s.up(3, 200, 100, 95);
    s.down(4, 100, 100, 150);
    s.up(4, 100, 100, 190);
    expect(s.kinds()).toEqual(['tap', 'cameraStart', 'cameraEnd', 'tap']);
  });
});

describe('system and mouse', () => {
  it('a cancelled pointer gives no order', () => {
    const s = make();
    s.down(1, 100, 100, 0);
    s.move(1, 150, 150, 30);
    expect(s.g.cancel({ id: 1, x: 150, y: 150, t: 40 })).toEqual([{ kind: 'boxCancel' }]);
    expect(s.g.current).toBe('idle');
  });

  it('mouse left button taps and draws boxes like a finger', () => {
    const s = make();
    const m = { type: 'mouse', button: 0 };
    s.down(1, 10, 10, 0, m);
    s.up(1, 10, 10, 50, m);
    s.down(1, 10, 10, 1000, m);
    s.move(1, 60, 60, 1050);
    s.up(1, 60, 60, 1100, m);
    expect(s.kinds()).toEqual(['tap', 'boxStart', 'boxEnd']);
  });

  it('mouse right button cancels at the pointer', () => {
    const s = make();
    expect(s.down(1, 40, 50, 0, { type: 'mouse', button: 2 })).toEqual([{ kind: 'cancel', x: 40, y: 50 }]);
    expect(s.up(1, 40, 50, 30, { type: 'mouse', button: 2 })).toEqual([]);
    expect(s.g.current).toBe('idle');
  });

  it('the mouse wheel zooms about the pointer: down zooms out, up zooms in', () => {
    const g = new GestureRecognizer();
    const [out] = g.wheel(300, 200, 100);
    const [inn] = g.wheel(300, 200, -100);
    expect(out?.kind === 'zoom' && out.scale).toBeLessThan(1);
    expect(inn?.kind === 'zoom' && inn.scale).toBeGreaterThan(1);
    expect(out).toMatchObject({ x: 300, y: 200 });
  });
});
