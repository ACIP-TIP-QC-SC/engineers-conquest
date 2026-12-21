import { expect, test, type Page } from '@playwright/test';

/** Phase 4 combat on screen: the Battle lab, the end of a match and its screen. */

async function ready(page: Page): Promise<void> {
  await page.goto('./');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
}

async function setCount(page: Page, side: number, unit: string, plus5: number): Promise<void> {
  const row = page.locator(`#lab-army-${side} .lab-row[data-unit="${unit}"]`);
  for (let k = 0; k < plus5; k++) await row.getByRole('button', { name: '+5' }).click();
}

test('the Battle lab: pick two armies, fight, and the end screen shows who won', async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  await page.locator('#main-menu-btn').click();
  await page.locator('#mm-lab').click();
  await expect(page.locator('#lab')).toBeVisible();
  await page.locator('[data-lab-faction="0:0"]').click();
  await page.locator('[data-lab-faction="1:1"]').click();
  await page.locator('[data-lab-map="1"]').click();
  await page.locator('[data-lab-attack="1"]').click();
  // Start waits for units on both sides.
  for (const side of [0, 1]) {
    const rows = page.locator(`#lab-army-${side} .lab-row`);
    for (let k = 0; k < (await rows.count()); k++) {
      const minus = rows.nth(k).getByRole('button', { name: '-5' });
      for (let n = 0; n < 60 && (await rows.nth(k).locator('strong').innerText()) !== '0'; n++) await minus.click();
    }
  }
  await expect(page.locator('#lab-start')).toBeDisabled();
  // Ten Hardhats against one Rivetman: the Hardhats win.
  await setCount(page, 0, 'hardhat', 2);
  await setCount(page, 1, 'rivetman', 0);
  await page.locator('#lab-army-1 .lab-row[data-unit="rivetman"]').getByRole('button', { name: '+1' }).click();
  await expect(page.locator('#lab-total-0')).toHaveText('10 / 250');
  await page.locator('#lab-start').click();
  await expect(page.locator('#lab')).toBeHidden();
  expect(await page.evaluate('window.__ec.isLab()')).toBe(true);
  await expect(page.locator('#econ')).toBeHidden();
  await expect(page.locator('#production-btn')).toBeHidden();
  await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(10);
  await expect(page.locator('#over')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#over-title')).toHaveText('Victory');
  await expect(page.locator('#over-stats')).toContainText('Enemy units destroyed');
  // Play again sets up the same fight.
  await page.locator('#over-again').click();
  await expect(page.locator('#over')).toBeHidden();
  await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(10);
  expect(await page.evaluate('window.__ec.overShown()')).toBe(false);
});

test('a base match: the opponent starts built up and its buildings show', async ({ page }) => {
  await ready(page);
  await expect.poll(() => page.evaluate('window.__ec.buildingsOf(1).length')).toBe(7);
  expect(await page.evaluate('window.__ec.isLab()')).toBe(false);
  await expect(page.locator('#main-menu-title')).toBeHidden();
  await page.locator('#main-menu-btn').click();
  await expect(page.locator('#main-menu .note')).toContainText('destroy every enemy building');
  await expect(page.locator('#mm-lab')).toBeVisible();
});
