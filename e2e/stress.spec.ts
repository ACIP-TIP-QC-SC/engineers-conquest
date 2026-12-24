import { expect, test } from '@playwright/test';

type Page = import('@playwright/test').Page;

const tick = async (page: Page): Promise<number> => Number(await page.locator('body').getAttribute('data-tick'));

/** The stress test controls live in the Menu, and show with the Stress panel on. */
async function openMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.locator('#menu')).toBeVisible();
  if (await page.locator('#controls').isHidden()) await page.locator('#hud-btn').click();
}

async function showPanel(page: Page): Promise<void> {
  await openMenu(page);
  if ((await page.locator('#hud-btn').getAttribute('aria-pressed')) !== 'true') await page.locator('#hud-btn').click();
  await page.getByRole('button', { name: 'Resume' }).click();
}

test('tank count, resolution and shadow buttons work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?mode=play');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);
  await showPanel(page);
  await expect(page.locator('#hud')).toContainText('300 tanks');

  await openMenu(page);
  await page.getByRole('button', { name: '500', exact: true }).click();
  await expect(page.getByRole('button', { name: '500', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: '1.5', exact: true }).click();
  await expect(page.getByRole('button', { name: '1.5', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-shadows="off"]').click();
  await expect(page.locator('[data-shadows="off"]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('#hud')).toContainText('500 tanks');
  await expect(page.locator('#hud')).toContainText('draws');

  // Settings, including the panel, are remembered for the next launch.
  await page.reload();
  await expect(page.locator('#hud')).toContainText('500 tanks', { timeout: 10_000 });
  await expect(page.locator('[data-shadows="off"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('a short test run records windows and reports every check', async ({ page, context, browserName }) => {
  // Its own waits add up to more than the usual 30 seconds on a slow build computer.
  test.setTimeout(60_000);
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./?mode=play&testMinutes=0.1&units=100');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);

  await openMenu(page);
  await page.getByRole('button', { name: /Start .* test/ }).click();
  await expect(page.locator('body')).toHaveAttribute('data-run-status', 'running');
  // The test runs with the computer playing both sides, menus closed.
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'stress');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('[data-units="200"]')).toBeDisabled();
  await expect(page.locator('#hud')).toContainText('TEST RUNNING');

  // 6 seconds of play, then the repeat check.
  await expect(page.locator('body')).toHaveAttribute('data-run-status', 'finished', { timeout: 20_000 });
  await expect(page.locator('body')).not.toHaveAttribute('data-result', 'pending', { timeout: 20_000 });
  const report = page.locator('#results-text');
  await expect(page.locator('#results')).toBeVisible();
  for (const check of ['Last window fps', 'Rules update time', 'Memory', 'Slowdown', 'No crash', 'Repeat check']) {
    await expect(report).toContainText(check);
  }
  await expect(report).toContainText('[PASS] No crash');
  await expect(report).toContainText('[PASS] Repeat check');
  await expect(report).toContainText('100 tanks');
  await expect(report).toContainText(/^\s+3\s/m); // three recorded windows

  if (browserName === 'chromium') {
    await page.getByRole('button', { name: 'Copy results' }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("Engineer's Conquest stress test");
  }
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#results')).toBeHidden();
  await openMenu(page);
  await page.getByRole('button', { name: 'Last results' }).click();
  await expect(page.locator('#results')).toBeVisible();
});

test('a run cut short by a reload is reported as interrupted', async ({ page }) => {
  await page.goto('./?mode=play&testMinutes=1&units=100');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);
  await openMenu(page);
  await page.getByRole('button', { name: /Start .* test/ }).click();
  await expect(page.locator('#hud')).toContainText('TEST RUNNING', { timeout: 5_000 });
  await page.reload();
  await expect(page.locator('#results')).toBeVisible({ timeout: 10_000 });
  // A reload first hides the page ("left"); a real crash gives "closed or reloaded".
  await expect(page.locator('#results-text')).toContainText(/\[FAIL\] No crash: the app (closed or reloaded|was left)/);
  await expect(page.locator('#results-text')).toContainText('Result: FAIL');
});

test('repeat check gives the same checksum twice', async ({ page }) => {
  await page.goto('./?mode=play&units=100');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);
  await openMenu(page);
  await page.getByRole('button', { name: 'Repeat check' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-repeat', 'pass', { timeout: 20_000 });
  await expect(page.locator('#toast')).toContainText('Repeat check passed');
});
