import { expect, test } from '@playwright/test';

test('opens, runs the rules and draws', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?mode=play&units=100');
  await expect(page.locator('#game')).toBeVisible();
  // The rules worker is ticking.
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
  // The measurement panel is in the Menu during play.
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Stress panel' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('#hud')).toContainText('100 tanks');
  await expect(page.locator('#hud')).toContainText('fps');
  expect(errors).toEqual([]);
});

test('works with no network after the first visit', async ({ page, context, browserName }) => {
  // Playwright's WebKit on Linux does not run service workers; Chromium covers this check.
  test.skip(browserName === 'webkit', 'service workers need Chromium in CI');
  await page.goto('./?quick');
  await expect(page.locator('body')).toHaveAttribute('data-offline-ready', 'true', { timeout: 15_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveTitle("Engineer's Conquest");
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
});

test('has the Home Screen install details', async ({ page, request }) => {
  await page.goto('./?quick');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const manifest = await (await request.get(href!)).json();
  expect(manifest.name).toBe("Engineer's Conquest");
  expect(manifest.orientation).toBe('landscape');
});
