import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

const loading = (page: Page): ReturnType<Page['locator']> => page.locator('#loading');
const menu = (page: Page): ReturnType<Page['locator']> => page.locator('#main-menu');
const tick = (page: Page): Promise<number> => page.evaluate(() => Number(document.body.dataset.tick ?? 0));

/** Notes in the page when a loading screen comes and goes, as a busy page answers a test late. */
async function watchLoading(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: number[] = ((window as unknown as { seen: number[] }).seen = []);
    new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>('#loading');
      if (el && el.hidden !== (seen.length % 2 === 0)) {
        seen.push(performance.now());
        document.body.dataset.tickBehind = document.body.dataset.tick;
      }
    }).observe(document, { subtree: true, childList: true, attributeFilter: ['hidden'] });
  });
}

/** How long each loading screen since the page opened has shown, in milliseconds. */
async function shownFor(page: Page): Promise<number[]> {
  await expect(loading(page)).toBeHidden({ timeout: 30_000 });
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  return seen.flatMap((t, i) => (i % 2 ? [t - seen[i - 1]!] : []));
}

test('opens on a loading screen, then the main menu with all four engineers', async ({ page }) => {
  await watchLoading(page);
  await page.goto('./', { waitUntil: 'commit' });
  await expect(loading(page)).toBeVisible();
  await expect(loading(page)).toContainText('CompactorCivil');
  const [first] = await shownFor(page);
  expect(first).toBeGreaterThanOrEqual(3000);
  await expect(menu(page)).toHaveAttribute('data-picture', 'default');
  await expect(page.locator('#mm-skirmish')).toHaveClass(/primary/);
  await expect(page.locator('#mm-resume')).toBeHidden();
  await expect(page.locator('#mm-continue')).toBeHidden();

  // Another vehicle at the next start.
  await page.reload({ waitUntil: 'commit' });
  await expect(loading(page)).toContainText('Tunnel Boring MachineCivil');
});

test('a match starts behind the loading screen of its faction, and its save brings that faction to the menu', async ({ page }) => {
  test.slow(); // four loading screens
  await page.addInitScript(() => localStorage.setItem('ec-settings', '{"shadows":false,"detail":false,"fps30":true,"faction":3,"enemy":0}'));
  await watchLoading(page);
  await page.goto('./');
  await expect(loading(page)).toBeHidden({ timeout: 30_000 });
  await page.locator('#mm-skirmish').click();
  await page.locator('#mm-start').click();
  await expect(loading(page)).toContainText('CorroderChemical');
  await expect(page.locator('#setup')).toBeHidden();
  const times = await shownFor(page);
  expect(times).toHaveLength(2);
  expect(Math.min(...times)).toBeGreaterThanOrEqual(3000);
  // The first update let the match be drawn, and then it waited.
  await expect(page.locator('body')).toHaveAttribute('data-tick-behind', '1');
  await expect.poll(() => tick(page)).toBeGreaterThan(1);

  await page.evaluate(() => (window as unknown as { __ec: { save(): void } }).__ec.save());
  await expect.poll(() => page.evaluate(() => document.body.dataset.savedTick)).toBeTruthy();
  await page.reload();
  await expect(loading(page)).toBeHidden({ timeout: 30_000 });
  await expect(menu(page)).toHaveAttribute('data-picture', 'chemical');
  await page.locator('#mm-continue').click();
  await expect(loading(page)).toContainText('Chemical');
  await expect(loading(page)).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('body')).toHaveAttribute('data-reload', 'pass');
  const at = await tick(page);
  await expect.poll(() => tick(page)).toBeGreaterThan(at);
});
