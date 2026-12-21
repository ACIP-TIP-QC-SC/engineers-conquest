import { expect, test } from '@playwright/test';

const tick = async (page: import('@playwright/test').Page): Promise<number> =>
  Number(await page.locator('body').getAttribute('data-tick'));

test('tank count, resolution and shadow buttons work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);
  await expect(page.locator('#hud')).toContainText('300 tanks');

  await page.getByRole('button', { name: '500', exact: true }).click();
  await expect(page.locator('#hud')).toContainText('500 tanks', { timeout: 5_000 });
  await expect(page.getByRole('button', { name: '500', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: '1.5', exact: true }).click();
  await expect(page.getByRole('button', { name: '1.5', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Off', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#hud')).toContainText('draws');

  // Settings are remembered for the next launch.
  await page.reload();
  await expect(page.locator('#hud')).toContainText('500 tanks', { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('a short test run records windows and reports every check', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./?testMinutes=0.1&units=100');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);

  await page.getByRole('button', { name: /Start .* test/ }).click();
  await expect(page.locator('body')).toHaveAttribute('data-run-status', 'running');
  await expect(page.getByRole('button', { name: '200', exact: true })).toBeDisabled();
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
  await page.getByRole('button', { name: 'Last results' }).click();
  await expect(page.locator('#results')).toBeVisible();
});

test('a run cut short by a reload is reported as interrupted', async ({ page }) => {
  await page.goto('./?testMinutes=1&units=100');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);
  await page.getByRole('button', { name: /Start .* test/ }).click();
  await expect(page.locator('#hud')).toContainText('TEST RUNNING', { timeout: 5_000 });
  await page.reload();
  await expect(page.locator('#results')).toBeVisible({ timeout: 10_000 });
  // A reload first hides the page ("left"); a real crash gives "closed or reloaded".
  await expect(page.locator('#results-text')).toContainText(/\[FAIL\] No crash: the app (closed or reloaded|was left)/);
  await expect(page.locator('#results-text')).toContainText('Result: FAIL');
});

test('repeat check gives the same checksum twice', async ({ page }) => {
  await page.goto('./?units=100');
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(5);
  await page.getByRole('button', { name: 'Repeat check' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-repeat', 'pass', { timeout: 20_000 });
  await expect(page.locator('#toast')).toContainText('Repeat check passed');
});
