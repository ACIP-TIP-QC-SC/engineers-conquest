import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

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
  await page.locator('#lab-faction-0 [data-lab-faction="0"]').click();
  await page.locator('#lab-faction-1 [data-lab-faction="1"]').click();
  await page.locator('#lab-maps [data-map="1"]').click();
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

test('enemy units show their health bars without being selected, your own do not', async ({ page }) => {
  test.setTimeout(60_000);
  // Five against three on open ground, all of them in view from the start.
  await page.addInitScript(() => {
    localStorage.setItem('ec-lab', JSON.stringify({ factions: [1, 0], map: 1, attack: false, counts: [{ strider: 5 }, { hardhat: 3 }] }));
  });
  await ready(page);
  await page.locator('#main-menu-btn').click();
  await page.locator('#mm-lab').click();
  await page.locator('[data-lab-fog="0"]').click();
  await page.locator('#lab-start').click();
  await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(5);
  await expect.poll(() => page.evaluate('window.__ec.enemiesOnScreen().length')).toBe(3);
  expect(await page.evaluate('window.__ec.selection()')).toEqual([]);
  await expect.poll(() => page.evaluate('window.__ec.unitBars()')).toBe(3);
});

test('a base match: the enemy base starts hidden in the fog of war, your own is in sight', async ({ page }) => {
  await ready(page);
  await expect.poll(() => page.evaluate('window.__ec.buildingsOf(0).length')).toBe(1);
  expect(await page.evaluate('window.__ec.buildingsOf(1).length')).toBe(0);
  const [, , , , x, y] = (await page.evaluate('window.__ec.buildingsOf(0)[0]')) as number[];
  expect(await page.evaluate(`window.__ec.fogAt(${x}, ${y})`)).toBe(2);
  expect(await page.evaluate(`window.__ec.fogAt(${191 - x!}, ${191 - y!})`)).toBe(0);
  expect(await page.evaluate('window.__ec.isLab()')).toBe(false);
  await expect(page.locator('#main-menu-title')).toBeHidden();
  await page.locator('#main-menu-btn').click();
  await expect(page.locator('#main-menu .note').first()).toContainText('destroy the enemy HQ');
  await expect(page.locator('#mm-lab')).toBeVisible();
});

test('the Battle lab has a fog switch, and mechs go into Overdrive with the Ability button', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    localStorage.setItem('ec-lab', JSON.stringify({ factions: [1, 0], map: 1, attack: false, counts: [{ strider: 3 }, { hardhat: 3 }] }));
  });
  await ready(page);
  const start = async (fog: string): Promise<void> => {
    await page.locator('#main-menu-btn').click();
    await page.locator('#mm-lab').click();
    await page.locator(`[data-lab-fog="${fog}"]`).click();
    await expect(page.locator(`[data-lab-fog="${fog}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#lab-start').click();
    await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(3);
  };
  await start('0');
  expect(await page.evaluate('window.__ec.fogAt(1, 1)')).toBe(2);
  await start('1');
  await expect.poll(() => page.evaluate('window.__ec.fogAt(1, 1)')).toBe(0);
  const ability = page.locator('[data-cmd="ability"]');
  await expect(ability).toBeDisabled();
  await page.locator('[data-cmd="allOnScreen"]').dblclick();
  await expect(ability).toHaveText('Overdrive');
  await ability.click();
  await expect(ability).toContainText(/Overdrive \d+ s/);
  expect(await page.evaluate('window.__ec.mine().every((u) => (window.__ec.state(u) & 8) !== 0)')).toBe(true);
});

test('Chemical: soldiers tapped onto a Fume Carrier climb in and Unload lets them out; sprays leave gas that clears', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('ec-lab', JSON.stringify({ factions: [3, 0], map: 3, attack: false, fog: false, counts: [{ maskedTrooper: 3, sprayer: 2, fumeCarrier: 1 }, { hardhat: 1 }] }));
  });
  await ready(page);
  await page.locator('#main-menu-btn').click();
  await page.locator('#mm-lab').click();
  await page.locator('#lab-start').click();
  await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(6);
  const ability = page.locator('[data-cmd="ability"]');
  const unload = page.locator('#unload-btn');
  // The troopers are units 0 to 2, the Sprayers 3 and 4, the carrier 5.
  const tapUnit = async (u: number): Promise<void> => {
    const [x, y] = (await page.evaluate(`window.__ec.unitScreen(${u})`)) as [number, number];
    await page.touchscreen.tap(x, y);
  };
  await tapUnit(0);
  await expect.poll(() => page.evaluate('window.__ec.selection()')).toEqual([0]);
  await page.locator('[data-cmd="sameType"]').click();
  await expect.poll(() => page.evaluate('window.__ec.selection()')).toEqual([0, 1, 2]);
  await expect(unload).toBeHidden();
  await tapUnit(5);
  await expect.poll(() => page.evaluate('window.__ec.aboard(5)'), { timeout: 20_000 }).toBe(3);
  // Those inside leave the selection and the screen.
  await expect.poll(() => page.evaluate('window.__ec.selection()')).toEqual([]);
  await expect.poll(() => page.evaluate('window.__ec.onScreen()')).toEqual([3, 4, 5]);
  await tapUnit(5);
  await expect(ability).toHaveText('Gas trail');
  await expect(unload).toHaveText('Unload 3 soldiers');
  await unload.click();
  await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(6);
  await expect(unload).toBeHidden();
  // Gas from the carrier's trail, and its button counting down.
  expect(await page.evaluate('window.__ec.gasTiles()')).toBe(0);
  await ability.click();
  await expect(ability).toContainText(/Gas trail \d+ s/);
  await expect.poll(() => page.evaluate('window.__ec.gasTiles()')).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate('window.__ec.gasTiles()'), { timeout: 30_000 }).toBe(0);
  // A Sprayer told to fire at the ground.
  const at = (await page.evaluate('(() => { const e = window.__ec; const [x, y] = e.unitScreen(3); return e.ground(x, y); })()')) as { x: number; y: number };
  await page.evaluate(`window.__ec.command({ kind: 6, units: [3], x: ${at.x + 2048}, y: ${at.y} })`);
  await expect.poll(() => page.evaluate('window.__ec.gasTiles()'), { timeout: 10_000 }).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
