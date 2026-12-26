import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { openSetup, pick, shows } from './setup';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Matches of four on Canyon Crossing. */

interface Ec {
  buildingsOf(owner: number): [number, string, number, number, number, number][];
  fogAt(tx: number, ty: number): number;
  look(tx: number, ty: number, distance: number): void;
  tileScreen(tx: number, ty: number): [number, number];
  overShown(): boolean;
}

const ec = <T>(page: Page, fn: (ec: Ec) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__ec)`) as Promise<T>;

async function ready(page: Page, saved = false): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  // With a saved match, the main menu opens and the new match waits.
  if (saved) return errors;
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
  return errors;
}

test('on Canyon Crossing four can play, and two against two starts with an ally in sight', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await ready(page);
  await openSetup(page);
  await expect(page.locator('.player[data-row]:visible')).toHaveCount(2);
  await pick(page, 'Map', 'Canyon Crossing');
  await expect(page.locator('.player[data-row]:visible')).toHaveCount(4);
  await expect(page.locator('#su-starts button')).toHaveCount(4);
  await pick(page, 'Game type', 'Free for all');
  await expect(shows(page, 'Team', 2)).toContainText('None');
  await expect(shows(page, 'Player', 2)).toContainText('Enemy');
  await pick(page, 'Game type', 'Team alliance');
  await expect(shows(page, 'Player', 2)).toContainText('Ally');
  await expect(shows(page, 'Start', 2)).toHaveText('4');
  await pick(page, 'Side', 'Electrical', 2);
  await pick(page, 'Side', 'Chemical', 1);
  await pick(page, 'Side', 'Mechanical', 3);
  await pick(page, 'Player', 'Expert', 1);
  await page.locator('#mm-start').click();
  await expect(page.locator('#setup')).toBeHidden();
  // The ally's base is in sight from the start; the enemies' are not.
  await expect.poll(() => ec(page, (e) => e.buildingsOf(2).length), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(() => ec(page, (e) => e.fogAt(28, 134))).toBe(2);
  expect(await ec(page, (e) => [e.buildingsOf(1).length, e.buildingsOf(3).length])).toEqual([0, 0]);
  expect(errors).toEqual([]);
});

test('when your HQ falls you watch your ally fight on, and can leave', async ({ page }) => {
  test.setTimeout(120_000);
  // A match saved a moment before the player's HQ falls.
  const save = readFileSync(new URL('./fixtures/hq-falling.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.15.0","save":${s}}`);
  }, save);
  const errors = await ready(page, true);
  await page.locator('#mm-continue').click();
  await expect(page.locator('#watch')).toBeHidden();
  await expect(page.locator('#watch')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#econ')).toBeHidden();
  await expect(page.locator('#production-btn')).toBeDisabled();
  await expect.poll(() => page.locator('body').getAttribute('data-minimap')).toBe('on');
  expect(await ec(page, (e) => e.overShown())).toBe(false);
  await page.locator('#watch-leave').click();
  await expect(page.locator('#over-title')).toHaveText('You left the match');
  await expect(page.locator('#over-players th')).toHaveText(['', /^You/, /^Red/, /^Yellow/, /^Ally/]);
  await expect(page.locator('#watch')).toBeHidden();
  expect(errors).toEqual([]);
});
