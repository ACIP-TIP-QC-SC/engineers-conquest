import { expect, test, type Page } from '@playwright/test';

/** Phase 3 base building: a match starts by default. */

interface Ec {
  worldMode(): string;
  buildings(): [string, number][];
  placement(): { type: number; tx: number; ty: number; ok: boolean } | null;
  tileScreen(tx: number, ty: number): [number, number];
  scrap(): number;
}

const ec = <T>(page: Page, fn: (ec: Ec) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__ec)`) as Promise<T>;

async function ready(page: Page): Promise<void> {
  await page.goto('./');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
  await expect.poll(() => ec(page, (e) => e.scrap())).toBe(5000);
}

async function tapAt(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([x, y]) => {
      const canvas = document.getElementById('game')!;
      for (const type of ['pointerdown', 'pointerup']) {
        canvas.dispatchEvent(
          new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true }),
        );
      }
    },
    [x, y] as const,
  );
}

test('a match starts with an HQ, Scrap and power, and the build menu shows what is locked', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  expect(await ec(page, (e) => e.worldMode())).toBe('match');
  expect(await ec(page, (e) => e.buildings())).toEqual([['siteOffice', 3]]);
  await expect(page.locator('#econ')).toContainText('Scrap 5,000');
  await expect(page.locator('#econ')).toContainText('Power 0 / 0');
  await page.locator('#production-btn').click();
  await expect(page.locator('#build')).toBeVisible();
  await expect(page.locator('[data-building="batchingPlant"]')).toHaveClass(/locked/);
  await expect(page.locator('[data-building="batchingPlant"]')).toContainText('Needs Generator Yard');
  await page.getByRole('tab', { name: 'Defenses' }).click();
  await expect(page.locator('[data-building="pillbox"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('place a power plant by touch: it goes up, Scrap goes down and power comes on', async ({ page }) => {
  await ready(page);
  await page.locator('#production-btn').click();
  await page.locator('[data-building="generatorYard"]').click();
  await expect(page.locator('#build')).toBeHidden();
  await expect(page.locator('#place-bar')).toBeVisible();
  const first = await ec(page, (e) => e.placement());
  expect(first?.ok).toBe(true);
  // Tap the HQ: red, and Place explains instead of building.
  const [hx, hy] = await ec(page, (e) => e.tileScreen(11, 105));
  await tapAt(page, hx, hy);
  await expect.poll(() => ec(page, (e) => e.placement()?.ok)).toBe(false);
  await expect(page.locator('#place-text')).toContainText('in the way');
  await page.locator('#place-ok').click();
  await expect(page.locator('#toast')).toContainText('in the way');
  // Back to a spot that fits, then Place.
  const [fx, fy] = await ec(page, (e) => e.tileScreen(18, 106));
  await tapAt(page, fx, fy);
  await expect.poll(() => ec(page, (e) => e.placement()?.ok)).toBe(true);
  await page.locator('#place-ok').click();
  await expect(page.locator('#place-bar')).toBeHidden();
  await expect.poll(() => ec(page, (e) => e.buildings().length)).toBe(2);
  await expect.poll(() => ec(page, (e) => e.buildings()[1]![1]), { timeout: 20_000 }).toBe(3);
  await expect(page.locator('#econ')).toContainText('Scrap 4,520');
  await expect(page.locator('#econ')).toContainText('Power 0 / 100');
  await expect(page.locator('#toast')).toContainText('Generator Yard is ready');
});

test('hold cancels placing', async ({ page }) => {
  await ready(page);
  await page.locator('#production-btn').click();
  await page.locator('[data-building="generatorYard"]').click();
  await expect(page.locator('#place-bar')).toBeVisible();
  await page.locator('#place-cancel').click();
  await expect(page.locator('#place-bar')).toBeHidden();
  await expect(page.locator('#commands')).toBeVisible();
  expect(await ec(page, (e) => e.placement())).toBeNull();
});

test('the main menu starts a Mechanical match', async ({ page }) => {
  await ready(page);
  await page.locator('#main-menu-btn').click();
  await page.getByRole('button', { name: 'New match: Mechanical Engineering' }).click();
  await expect.poll(() => ec(page, (e) => e.buildings())).toEqual([['assemblyHall', 3]]);
  await page.locator('#production-btn').click();
  await expect(page.locator('[data-building="combustionPlant"]')).toBeVisible();
});
