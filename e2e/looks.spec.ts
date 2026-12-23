import { expect, test } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

test('cards, panels and the Battle lab show pictures taken from the models, and maps show their ground', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
  await page.locator('#production-btn').click();
  const waiting = (where: string) => page.locator(`${where} .pic:not([src^="data:image/png"])`);
  await expect(page.locator('#cards .pic').first()).toBeVisible({ timeout: 20_000 });
  await expect(waiting('#cards')).toHaveCount(0, { timeout: 20_000 });
  // Not an empty picture: something stands in the middle of it.
  const middle = await page.locator('#cards .pic').first().evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [img.naturalWidth, img.naturalHeight];
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    return [...g.getImageData(c.width / 2, c.height * 0.55, 1, 1).data];
  });
  expect(middle[3]).toBeGreaterThan(200);
  expect(middle[0]! + middle[1]! + middle[2]!).toBeGreaterThan(60);
  // The game itself goes on as before.
  await page.locator('[data-tab="units"]').click();
  await expect(waiting('#cards')).toHaveCount(0, { timeout: 20_000 });
  await page.locator('#main-menu-btn').click();
  await expect(page.locator('#mm-maps canvas.ground')).toHaveCount(5);
  await expect(page.locator('#build')).toBeHidden();
  await page.locator('#mm-lab').click();
  await expect(waiting('#lab')).toHaveCount(0, { timeout: 30_000 });
  expect(errors).toEqual([]);
});
