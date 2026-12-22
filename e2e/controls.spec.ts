import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/**
 * Touch controls, driven with synthetic PointerEvents so several fingers can be
 * down at once in every browser. Finger ids start at 1.
 */

interface Ec {
  unitScreen(u: number): [number, number] | null;
  mine(): number[];
  onScreen(): number[];
  selection(): number[];
  order(u: number): number;
  camera(): { x: number; z: number; distance: number; view: string };
  groups(): number[];
  mode(): string | null;
}

declare global {
  interface Window {
    __ec: Ec;
  }
}

async function ready(page: Page): Promise<void> {
  await page.goto('./?mode=play&units=200');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(10);
  // Wait for tanks to be drawn on screen.
  await expect.poll(() => page.evaluate(() => window.__ec.onScreen().length)).toBeGreaterThan(5);
}

/** Sends one pointer event: down goes to the battlefield, move and up bubble to the window. */
async function finger(page: Page, type: 'down' | 'move' | 'up', id: number, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([type, id, x, y]) => {
      const canvas = document.getElementById('game')!;
      canvas.dispatchEvent(
        new PointerEvent(`pointer${type}`, {
          pointerId: id as number,
          clientX: x as number,
          clientY: y as number,
          pointerType: 'touch',
          isPrimary: id === 1,
          button: 0,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    [type, id, x, y] as const,
  );
}

async function tap(page: Page, x: number, y: number): Promise<void> {
  await finger(page, 'down', 1, x, y);
  await finger(page, 'up', 1, x, y);
}

const ec = <T>(page: Page, fn: (ec: Ec) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__ec)`) as Promise<T>;

/** Screen spot of one of our tanks, away from the edges and buttons. */
async function ownTank(page: Page): Promise<{ u: number; x: number; y: number }> {
  return ec(page, (e) => {
    for (const u of e.onScreen()) {
      const p = e.unitScreen(u)!;
      if (p[0] > 150 && p[0] < 1100 && p[1] > 100 && p[1] < 700) return { u, x: p[0], y: p[1] };
    }
    throw new Error('no tank on screen');
  });
}

/** An empty ground spot: no tank within 60 points. */
async function emptySpot(page: Page): Promise<{ x: number; y: number }> {
  return ec(page, (e) => {
    const near = (x: number, y: number) =>
      [...e.mine(), ...Array.from({ length: 400 }, (_, i) => i)].some((u) => {
        const p = e.unitScreen(u);
        return p !== null && Math.hypot(p[0] - x, p[1] - y) < 60;
      });
    for (let y = 120; y < 650; y += 40) for (let x = 200; x < 1100; x += 40) if (!near(x, y)) return { x, y };
    throw new Error('no empty ground');
  });
}

test('tap selects a tank, tap on the ground moves it, hold deselects', async ({ page }) => {
  await ready(page);
  const t = await ownTank(page);
  await tap(page, t.x, t.y);
  await expect.poll(() => ec(page, (e) => e.selection())).toEqual([t.u]);
  await expect(page.locator('#selection-info')).toHaveText('1 selected');

  const spot = await emptySpot(page);
  await tap(page, spot.x, spot.y);
  await expect.poll(() => page.evaluate((u) => window.__ec.order(u), t.u)).toBe(1); // moving

  await finger(page, 'down', 1, spot.x, spot.y);
  await expect(page.locator('#hold-ring')).toBeVisible();
  await page.waitForTimeout(700);
  await finger(page, 'up', 1, spot.x, spot.y);
  await expect(page.locator('#hold-ring')).toBeHidden();
  await expect.poll(() => ec(page, (e) => e.selection().length)).toBe(0);
});

test('dragging one finger draws a box that selects the tanks inside', async ({ page }) => {
  await ready(page);
  await finger(page, 'down', 1, 120, 60);
  await finger(page, 'move', 1, 600, 400);
  await expect(page.locator('#box')).toBeVisible();
  await finger(page, 'move', 1, 1150, 740);
  await finger(page, 'up', 1, 1150, 740);
  await expect(page.locator('#box')).toBeHidden();
  const n = await ec(page, (e) => e.selection().length);
  expect(n).toBeGreaterThan(3);
});

test('a second finger during a box cancels it and moves the map instead', async ({ page }) => {
  await ready(page);
  const before = await ec(page, (e) => e.camera());
  await finger(page, 'down', 1, 300, 200);
  await finger(page, 'move', 1, 600, 500);
  await finger(page, 'down', 2, 800, 500);
  await expect(page.locator('#box')).toBeHidden();
  await finger(page, 'move', 1, 600, 400);
  await finger(page, 'move', 2, 800, 400);
  await finger(page, 'up', 1, 600, 400);
  await finger(page, 'up', 2, 800, 400);
  expect(await ec(page, (e) => e.selection().length)).toBe(0);
  const after = await ec(page, (e) => e.camera());
  expect(after.z).toBeGreaterThan(before.z); // map dragged up: the view moves south
});

test('a two-finger scroll moves the map without zooming or giving orders', async ({ page }) => {
  await ready(page);
  const t = await ownTank(page);
  await tap(page, t.x, t.y);
  const before = await ec(page, (e) => e.camera());
  await finger(page, 'down', 1, 400, 300);
  await finger(page, 'down', 2, 600, 300);
  for (let i = 1; i <= 10; i++) {
    // The gap drifts by up to 8%: still a scroll.
    await finger(page, 'move', 1, 400 - i * 0.8, 300 + i * 15);
    await finger(page, 'move', 2, 600 + i * 0.8, 300 + i * 15);
  }
  await finger(page, 'up', 1, 392, 450);
  await finger(page, 'up', 2, 608, 450);
  const after = await ec(page, (e) => e.camera());
  expect(after.distance).toBe(before.distance);
  expect(after.z).toBeLessThan(before.z - 5);
  await page.waitForTimeout(200);
  expect(await page.evaluate((u) => window.__ec.order(u), t.u)).toBe(0); // still idle
  expect(await ec(page, (e) => e.selection())).toEqual([t.u]);
});

test('pinching zooms in, and three fingers never zoom', async ({ page }) => {
  await ready(page);
  const start = await ec(page, (e) => e.camera().distance);
  await finger(page, 'down', 1, 500, 400);
  await finger(page, 'down', 2, 700, 400);
  for (let i = 1; i <= 10; i++) {
    await finger(page, 'move', 1, 500 - i * 10, 400);
    await finger(page, 'move', 2, 700 + i * 10, 400);
  }
  await finger(page, 'up', 1, 400, 400);
  await finger(page, 'up', 2, 800, 400);
  const zoomed = await ec(page, (e) => e.camera().distance);
  expect(zoomed).toBeLessThan(start * 0.85);

  await finger(page, 'down', 1, 500, 400);
  await finger(page, 'down', 2, 700, 400);
  await finger(page, 'down', 3, 600, 300);
  await finger(page, 'move', 1, 300, 450);
  await finger(page, 'move', 2, 900, 450);
  await finger(page, 'move', 3, 600, 150);
  for (const id of [1, 2, 3]) await finger(page, 'up', id, 600, 400);
  expect(await ec(page, (e) => e.camera().distance)).toBe(zoomed);
});

test('View size steps through close, normal and wide', async ({ page }) => {
  await ready(page);
  const view = page.locator('#view-label');
  await expect(view).toHaveText('normal');
  await page.locator('#view-btn').click();
  await expect(view).toHaveText('wide');
  await page.locator('#view-btn').click();
  await expect(view).toHaveText('close');
});

test('next-tap commands light up and switch off', async ({ page }) => {
  await ready(page);
  const attack = page.getByRole('button', { name: 'Attack move' });
  await attack.click();
  await expect(page.locator('#toast')).toContainText('Select units first');
  const t = await ownTank(page);
  await tap(page, t.x, t.y);
  await attack.click();
  await expect(attack).toHaveClass(/lit/);
  await attack.click();
  await expect(attack).not.toHaveClass(/lit/);
  await expect(page.getByRole('button', { name: 'Ability' })).toBeDisabled();
});

test('groups: hold a number to save, tap to select, it shows green', async ({ page }) => {
  await ready(page);
  await page.locator('#groups-btn').click();
  const one = page.locator('[data-group="0"]');
  await expect(one).toBeVisible();

  await finger(page, 'down', 1, 120, 60);
  await finger(page, 'move', 1, 1150, 740);
  await finger(page, 'up', 1, 1150, 740);
  const chosen = await ec(page, (e) => e.selection().length);
  expect(chosen).toBeGreaterThan(0);

  const press = (type: string) =>
    one.dispatchEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true });
  await press('pointerdown');
  await page.waitForTimeout(700);
  await press('pointerup');
  await expect.poll(() => ec(page, (e) => e.groups()[0])).toBe(chosen);
  await expect(one).toHaveClass(/selected/);

  const spot = await emptySpot(page);
  await finger(page, 'down', 1, spot.x, spot.y);
  await page.waitForTimeout(700);
  await finger(page, 'up', 1, spot.x, spot.y);
  await expect.poll(() => ec(page, (e) => e.selection().length)).toBe(0);
  await expect(one).not.toHaveClass(/selected/);

  await one.click();
  await expect.poll(() => ec(page, (e) => e.selection().length)).toBe(chosen);
  await expect(one).toHaveClass(/selected/);
});

test('the Menu pauses the battle and Resume carries on', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-paused', 'true');
  await page.waitForTimeout(300);
  const a = Number(await page.locator('body').getAttribute('data-tick'));
  await page.waitForTimeout(600);
  expect(Number(await page.locator('body').getAttribute('data-tick'))).toBe(a);
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-paused', 'false');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick'))).toBeGreaterThan(a);
});

test('on the Home Screen a black strip sits under the status bar and touches still land', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    document.documentElement.classList.add('home-screen');
    window.dispatchEvent(new Event('resize'));
  });
  const top = await page.evaluate(() => document.getElementById('game')!.getBoundingClientRect().top);
  expect(top).toBe(36);
  await page.waitForTimeout(200); // a frame with the new camera size
  const t = await ownTank(page);
  await tap(page, t.x, t.y);
  await expect.poll(() => ec(page, (e) => e.selection())).toEqual([t.u]);
});

test('a message leaves nothing behind in the top strip once it goes', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => document.documentElement.classList.add('home-screen'));
  const toast = page.locator('#toast');
  await expect(toast).toBeHidden();
  await page.getByRole('button', { name: 'Stop' }).click(); // nothing selected: "Select units first"
  await expect(toast).toBeVisible();
  await expect(toast).toHaveText('Select units first');
  await expect(toast).toBeHidden({ timeout: 5000 });
  expect(await toast.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
});

test('hold one finger and tap a selected tank with a second: only that tank leaves', async ({ page }) => {
  await ready(page);
  await finger(page, 'down', 1, 120, 60);
  await finger(page, 'move', 1, 1150, 740);
  await finger(page, 'up', 1, 1150, 740);
  const before = await ec(page, (e) => e.selection());
  expect(before.length).toBeGreaterThan(2);
  // A selected tank with no other tank close by on screen, so the tap can only mean it.
  const u = await page.evaluate((sel) => {
    const ec = window.__ec;
    const all = Array.from({ length: 400 }, (_, i) => i).filter((i) => ec.unitScreen(i) !== null);
    return (
      sel.find((s) => {
        const p = ec.unitScreen(s)!;
        return all.every((o) => o === s || Math.hypot(ec.unitScreen(o)![0] - p[0], ec.unitScreen(o)![1] - p[1]) > 40);
      }) ?? sel[0]!
    );
  }, before);
  const spot = await emptySpot(page);
  await finger(page, 'down', 1, spot.x, spot.y);
  await page.waitForTimeout(700); // the ring fills; the hold waits for the lift
  // On a slow machine, frames (and so the hold) can lag: wait until the ring is full.
  await expect.poll(() => page.evaluate(() => Number(document.getElementById('hold-ring')!.style.getPropertyValue('--p') || 0))).toBe(1);
  // Where the tank is now: it may have moved during the hold on a slow machine.
  const p = (await page.evaluate((u) => window.__ec.unitScreen(u), u))!;
  // Down and up in one go: a slow test machine can take longer than a tap per round trip.
  await page.evaluate(
    ([x, y]) => {
      const canvas = document.getElementById('game')!;
      for (const type of ['pointerdown', 'pointerup']) {
        canvas.dispatchEvent(
          new PointerEvent(type, { pointerId: 2, clientX: x, clientY: y, pointerType: 'touch', isPrimary: false, button: 0, bubbles: true, cancelable: true }),
        );
      }
    },
    [p[0], p[1]] as const,
  );
  await finger(page, 'up', 1, spot.x, spot.y);
  const after = await ec(page, (e) => e.selection());
  expect(after).toEqual(before.filter((x) => x !== u));
});

test('help opens and closes', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.locator('#help')).toContainText('Move the map');
  await page.locator('#help-close').click();
  await expect(page.locator('#help')).toBeHidden();
});

test('portrait shows the turn-your-iPad screen', async ({ page }) => {
  await ready(page);
  await expect(page.locator('#portrait')).toBeHidden();
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.locator('#portrait')).toBeVisible();
  await expect(page.locator('#portrait')).toContainText('Turn your iPad');
});
