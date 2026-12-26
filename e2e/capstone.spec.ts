import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { openSetup } from './setup';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Capstones on screen: countdowns, aiming a strike, and the setting that leaves them out. */

const ec = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`((e) => ${fn})(window.__ec)`) as Promise<T>;

test('a ready Capstone is aimed by touch and strikes', async ({ page }) => {
  test.setTimeout(90_000);
  // A Grand Trebuchet of the player's, ready, by a few enemy buildings and an enemy Capstone that is still charging.
  const save = readFileSync(new URL('./fixtures/capstone.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.21.0","save":${s}}`);
  }, save);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  await page.locator('#mm-continue').click();
  await expect(page.locator('#main-menu')).toBeHidden();

  const mine = page.locator('#capstones [data-player="0"]');
  await expect(mine).toHaveText('Wrecking Slug ready: tap to aim');
  await expect(page.locator('#capstones [data-player="1"]')).toContainText(/Seismic Strike \d:\d\d/);

  // The one near the player's Capstone; another stands in the enemy's base.
  const camp = async (): Promise<unknown[] | undefined> => (await ec<unknown[][]>(page, 'e.buildingsOf(1)')).find((b) => b[1] === 'workerCamp' && Number(b[4]) < 60);
  await expect.poll(camp).toBeTruthy();
  await ec(page, 'e.look(46, 146, 26)');
  await mine.click();
  await expect(page.locator('#place-bar')).toBeVisible();
  await expect(page.locator('#place-ok')).toHaveText('Strike');
  // Tap the Worker Camp, then Strike.
  const [, , , , tx, ty] = (await camp()) as [number, string, number, number, number, number];
  const [x, y] = await ec<[number, number]>(page, `e.tileScreen(${tx}, ${ty})`);
  await page.touchscreen.tap(x, y);
  await expect.poll(() => ec<{ tx: number; ty: number }>(page, 'e.placement()').then((p) => Math.max(Math.abs(p.tx + 1 - tx), Math.abs(p.ty + 1 - ty)))).toBeLessThanOrEqual(1);
  expect(await ec<number>(page, 'e.strikes()')).toBe(1);
  await page.locator('#place-ok').click();
  await expect(page.locator('#place-bar')).toBeHidden();
  await expect(mine).toContainText('5:5');
  await expect.poll(() => ec<number>(page, 'e.strikes()')).toBe(1);
  await expect.poll(camp, { timeout: 20_000 }).toBeUndefined();
  await expect.poll(() => ec<number>(page, 'e.strikes()')).toBe(0);
  expect(errors).toEqual([]);
});

test('Capstones can be left out of a match', async ({ page }) => {
  await page.goto('./?quick');
  const start = async (on: boolean): Promise<void> => {
    await openSetup(page);
    await page.locator('[data-option="capstones"]').click();
    await expect(page.locator('[data-option="capstones"]')).toHaveAttribute('aria-checked', String(on));
    await page.locator('#mm-start').click();
    await page.locator('#production-btn').click();
  };
  await start(false);
  await expect(page.locator('#cards [data-building]').first()).toBeVisible();
  await expect(page.locator('#cards [data-building="pileDriverArray"]')).toHaveCount(0);
  await start(true);
  await expect(page.locator('#cards [data-building="pileDriverArray"]')).toBeAttached();
});
