import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Tier 3 on screen: abilities that need a spot. */

const ec = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`((e) => ${fn})(window.__ec)`) as Promise<T>;

test('Burrow and Leap wait for a tap on the ground', async ({ page }) => {
  test.setTimeout(90_000);
  // A Tunnel Boring Machine, a Hardhat and an Apex Mutant beside the player's base, with fog of war.
  const save = readFileSync(new URL('./fixtures/tier3.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.20.0","save":${s}}`);
  }, save);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  await page.locator('#mm-continue').click();
  await expect(page.locator('#main-menu')).toBeHidden();

  await expect.poll(() => ec<number[]>(page, 'e.mine()').then((all) => all.length)).toBe(3);
  const [borer, man, apex] = (await ec<number[]>(page, 'e.mine()')) as [number, number, number];
  await ec(page, 'e.look(36, 150, 24)');
  const tap = async (u: number): Promise<void> => {
    await expect.poll(() => ec<number[] | null>(page, `e.unitScreen(${u})`)).not.toBeNull();
    const [x, y] = await ec<[number, number]>(page, `e.unitScreen(${u})`);
    await page.touchscreen.tap(x, y);
  };
  const ground = async (tx: number, ty: number): Promise<void> => {
    const [x, y] = await ec<[number, number]>(page, `e.tileScreen(${tx}, ${ty})`);
    await page.touchscreen.tap(x, y);
  };
  const ability = page.locator('[data-cmd="ability"]');

  // Leap: the button lights up and waits; a tap on the ground sends it off.
  await tap(apex);
  await expect(ability).toHaveText('Leap');
  await ability.click();
  await expect(ability).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#selection-info')).toContainText('tap a spot');
  await ground(41, 148);
  await expect(ability).toHaveAttribute('aria-pressed', 'false');
  await expect(ability).toContainText(/Leap \d+ s/);

  // The Hardhat climbs in, and the machine goes under with it.
  await tap(man);
  await tap(borer);
  await expect.poll(() => ec<number[]>(page, 'e.mine()'), { timeout: 20_000 }).not.toContain(man);
  await tap(borer);
  await expect(page.locator('#unload-btn')).toHaveText('Unload 1 soldier');
  await expect(ability).toHaveText('Burrow');
  await ability.click();
  await ground(39, 153);
  await expect.poll(() => ec<number[]>(page, 'e.mine()')).not.toContain(borer);
  // 15 seconds later both are up.
  await expect.poll(() => ec<number[]>(page, 'e.mine()'), { timeout: 40_000 }).toEqual(expect.arrayContaining([borer, man]));
  expect(errors).toEqual([]);
});
