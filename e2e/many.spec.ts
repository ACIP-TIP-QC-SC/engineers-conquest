import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';
import { openSetup, pick, shows } from './setup';

test.use({ storageState: lightDrawing });

/** Matches of five, six and eight. */

interface Ec {
  buildingsOf(owner: number): [number, string, number, number, number, number][];
}

const mine = (page: Page, owner: number): Promise<number> => page.evaluate((o) => (window as unknown as { __ec: Ec }).__ec.buildingsOf(o).length, owner);
const ticks = async (page: Page): Promise<number> => Number(await page.locator('body').getAttribute('data-tick'));

for (const [map, players] of [
  ['Crater Basin', 5],
  ['River Delta', 6],
  ['Grand Junction', 8],
] as const) {
  test(`${players} can play on ${map}`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('./?quick');
    await expect.poll(() => ticks(page), { timeout: 10_000 }).toBeGreaterThan(5);
    await openSetup(page);
    await pick(page, 'Map', map);
    await pick(page, 'Game type', 'Team alliance');
    await expect(page.locator('.player[data-row]:visible')).toHaveCount(players);
    await expect(page.locator('#su-starts button')).toHaveCount(players);
    // The last row and the button to start can be reached.
    await expect(shows(page, 'Team', players - 1)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#mm-start')).toBeInViewport({ ratio: 1 });
    const allies: number[] = [];
    for (let k = 1; k < players; k++) if ((await shows(page, 'Player', k).textContent())!.includes('Ally')) allies.push(k);
    expect(allies.length).toBeGreaterThanOrEqual(Math.floor(players / 2) - 1);

    await page.locator('#mm-start').click();
    await expect(page.locator('#setup')).toBeHidden();
    // You see your own base and those of your allies, but no enemy's.
    for (let k = 0; k < players; k++) {
      if (k === 0 || allies.includes(k)) await expect.poll(() => mine(page, k), { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
      else expect(await mine(page, k)).toBe(0);
    }
    const from = await ticks(page);
    await expect.poll(() => ticks(page), { timeout: 20_000 }).toBeGreaterThan(from + 45);
    expect(errors).toEqual([]);
  });
}
