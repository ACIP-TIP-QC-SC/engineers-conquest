import { expect, test, type Page } from '@playwright/test';
import { ORDER_ATTACK_MOVE } from '../src/sim/commands';
import { openSetup, pick } from './setup';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Two levels on the screen: taps, placing and the map choice on Snowline City. */

interface Ec {
  look(x: number, z: number, distance?: number): void;
  tileScreen(tx: number, ty: number): [number, number];
  ground(x: number, y: number): { x: number; y: number };
  mine(): number[];
  command(c: object): void;
}

async function ready(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
  return errors;
}

test('a tap lands on the tile it touches on the plateau, the ramp and the low ground', async ({ page }) => {
  const errors = await ready(page);
  for (const [tx, ty] of [
    [40, 150], // plateau
    [26, 119], // ramp
    [61, 155], // the other ramp
    [70, 120], // low ground
  ] as const) {
    const hit = await page.evaluate(
      ([tx, ty]) => {
        const e = (window as unknown as { __ec: Ec }).__ec;
        e.look(tx, ty, 60);
        const [x, y] = e.tileScreen(tx, ty);
        const g = e.ground(x, y);
        return [Math.floor(g.x / 1024), Math.floor(g.y / 1024)];
      },
      [tx, ty] as const,
    );
    expect(hit).toEqual([tx, ty]);
  }
  expect(errors).toEqual([]);
});

test('a building cannot be placed across the edge of a plateau, and the note says why', async ({ page }) => {
  await ready(page);
  await page.locator('#production-btn').click();
  await page.locator('[data-building="generatorYard"]').click();
  await expect(page.locator('#place-bar')).toBeVisible();
  await page.evaluate(() => (window as unknown as { __ec: Ec }).__ec.look(26, 128, 45));
  const [x, y] = await page.evaluate(() => (window as unknown as { __ec: Ec }).__ec.tileScreen(26, 120));
  await page.evaluate(
    ([x, y]) => {
      const canvas = document.getElementById('game')!;
      for (const type of ['pointerdown', 'pointerup']) {
        canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true }));
      }
    },
    [x, y] as const,
  );
  await expect(page.locator('#place-bar')).toContainText('cliff or a ramp');
  await expect(page.locator('#place-bar')).toHaveClass(/bad/);
});

test('the main menu offers the maps, and the Battle lab offers them and open ground', async ({ page }) => {
  await ready(page);
  await openSetup(page);
  const map = page.locator('#setup [data-pick="Map"]');
  await expect(map).toHaveText('Snowline City2 players');
  await map.click();
  await expect(page.locator('.pick-list .words')).toHaveText(['Desert Lake2 players', 'Island City2 players', 'Snowline City2 players', 'Canyon Crossing4 players', 'Timber Valley4 players', 'Crater Basin5 players', 'River Delta6 players', 'Grand Junction8 players']);
  await page.keyboard.press('Escape');
  await pick(page, 'Sort maps', 'Map name ↓');
  await map.click();
  await expect(page.locator('.pick-list .words').first()).toHaveText('Timber Valley4 players');
  await page.keyboard.press('Escape');
  await page.locator('#su-back').click();
  await page.locator('#mm-lab').click();
  await expect(page.locator('#lab-maps button')).toHaveText(['Open ground', 'Snowline City', 'Desert Lake', 'Island City', 'Canyon Crossing', 'Timber Valley', 'Crater Basin', 'River Delta', 'Grand Junction']);
  // The map for four holds twice the units.
  await page.locator('#lab-maps [data-map="4"]').click();
  await expect(page.locator('#lab-total-0')).toContainText('/ 500');
  await page.locator('#lab-maps [data-map="0"]').click();
  await expect(page.locator('#lab-total-0')).toContainText('/ 250');
  await expect(page.locator('#lab-maps [data-map="0"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#lab-start').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ec: Ec }).__ec.mine().length)).toBeGreaterThan(0);
});

test('the speed test starts 500 against 500 on Canyon Crossing, and your army sets off by itself', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await ready(page);
  await page.locator('#main-menu-btn').click();
  await page.locator('#mm-lab').click();
  await page.locator('#lab-speed').click();
  await expect(page.locator('#lab')).toBeHidden();
  await expect.poll(() => page.evaluate('window.__ec.mine().length'), { timeout: 30_000 }).toBe(500);
  await expect.poll(() => page.evaluate(`window.__ec.mine().filter((u) => window.__ec.order(u) === ${ORDER_ATTACK_MOVE}).length`), { timeout: 30_000 }).toBeGreaterThan(450);
  expect(errors).toEqual([]);
});

test('a match saved by an older version is not offered, and the game says so', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ec-save', JSON.stringify({ savedAt: 1, version: '0.9.2', save: { format: 4, mode: 'match', tick: 900, factions: [0, 1] } }));
  });
  await ready(page);
  await expect(page.locator('#main-menu')).toBeHidden();
  await expect(page.getByText('older version')).toBeVisible();
});

test('a new match starts on the chosen map, and the choice is remembered', async ({ page }) => {
  const errors = await ready(page);
  await openSetup(page);
  await pick(page, 'Map', 'Island City');
  await pick(page, 'Side', 'Mechanical', 0);
  await page.locator('#mm-start').click();
  // Your HQ stands on the home island: its tile is in the middle of the view.
  const mid = await page.evaluate(() => {
    const e = (window as unknown as { __ec: Ec }).__ec;
    const [x, y] = e.tileScreen(26, 152);
    return e.ground(x, y);
  });
  expect([Math.floor(mid.x / 1024), Math.floor(mid.y / 1024)]).toEqual([26, 152]);
  await expect.poll(() => page.evaluate('window.__ec.buildingsOf(0).map((b) => [b[1], b[4], b[5]])')).toEqual([['assemblyHall', 26, 152]]);
  await page.evaluate('window.__ec.save()');
  await expect.poll(() => page.locator('body').getAttribute('data-saved-tick')).not.toBeNull();
  await page.reload();
  await expect(page.locator('#main-menu')).toBeVisible();
  await page.locator('#mm-skirmish').click();
  await expect(page.locator('#setup [data-pick="Map"]')).toContainText('Island City');
  expect(errors).toEqual([]);
});
