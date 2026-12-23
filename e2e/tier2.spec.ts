import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Tier 2 on screen: what needs a lab, the EMP Van's Pulse and the Capacitor Bank's Surge. */

type Building = [number, string, number, number, number, number];

const ec = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`((e) => ${fn})(window.__ec)`) as Promise<T>;
/** Switched off by a pulse (STATE_OFF). */
const OFF = 128;

test('Electrical: the EMP Van needs its lab, Pulse stops the tanks near it, and Surge has to recharge', async ({ page }) => {
  test.setTimeout(90_000);
  // An Electrical base with a Capacitor Bank but no lab, and an EMP Van beside three enemy tanks.
  const save = readFileSync(new URL('./fixtures/tier2-base.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.17.0","save":${s}}`);
  }, save);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await page.locator('#mm-continue').click();
  await expect(page.locator('#main-menu')).toBeHidden();

  // Pulse.
  const buildings = await ec<Building[]>(page, 'e.buildingsOf(0)');
  const van = (await ec<number[]>(page, 'e.mine()')).at(-1)!;
  await ec(page, 'e.look(33, 148, 24)');
  await expect.poll(() => ec<number[] | null>(page, `e.unitScreen(${van})`)).not.toBeNull();
  const [vx, vy] = await ec<[number, number]>(page, `e.unitScreen(${van})`);
  await page.touchscreen.tap(vx, vy);
  const ability = page.locator('[data-cmd="ability"]');
  await expect(ability).toHaveText('Pulse');
  await ability.click();
  await expect(ability).toContainText(/Pulse \d+ s/);
  await expect.poll(() => ec(page, `e.enemiesOnScreen().filter((u) => e.state(u) & ${OFF}).length`)).toBe(3);

  // The lab is missing, so the van can't be ordered again.
  await page.locator('#production-btn').click();
  await page.locator('[data-tab="units"]').click();
  await expect(page.locator('#cards [data-unit="empVan"]')).toContainText('Needs Power Electronics Lab');
  await page.locator('#cards [data-unit="empVan"]').click();
  await expect(page.locator('#toast')).toContainText('Needs Power Electronics Lab');
  await page.locator('#production-btn').click();

  // Surge.
  const bank = buildings.find((b) => b[1] === 'capacitorBank')!;
  await ec(page, `e.look(${bank[4]}, ${bank[5]}, 24)`);
  const [bx, by] = await ec<[number, number]>(page, `e.tileScreen(${bank[4]}, ${bank[5]})`);
  await page.touchscreen.tap(bx, by);
  await expect.poll(() => ec(page, 'e.selectedBuilding()')).toBe(bank[0]);
  await expect(ability).toHaveText('Surge');
  await ability.click();
  await expect(ability).toContainText(/Surge 1\d\d s/);
  await expect(page.locator('#power-text')).toContainText(/Surge \d+ s/);
  expect(errors).toEqual([]);
});
