import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Engineers and tech buildings on screen. */

const ec = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`((e) => ${fn})(window.__ec)`) as Promise<T>;

test('an Engineer occupies a Tech Hospital and leaves it again; another repairs the HQ', async ({ page }) => {
  test.setTimeout(90_000);
  // An Engineer and a hurt Hardhat by the Tech Hospital, and an Engineer below the damaged HQ.
  const save = readFileSync(new URL('./fixtures/engineers.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.31.0","save":${s}}`);
  }, save);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await page.locator('#mm-continue').click();
  await expect(page.locator('#main-menu')).toBeHidden();
  await expect.poll(() => ec<number[]>(page, 'e.mine()').then((all) => all.length)).toBe(3);

  const byHospital = 1;
  const byHq = 3;
  const hospital = 3;
  const tap = async (u: number): Promise<void> => {
    await expect.poll(() => ec<number[] | null>(page, `e.unitScreen(${u})`)).not.toBeNull();
    const [x, y] = await ec<[number, number]>(page, `e.unitScreen(${u})`);
    await page.touchscreen.tap(x, y);
  };
  const ground = async (tx: number, ty: number): Promise<void> => {
    const [x, y] = await ec<[number, number]>(page, `e.tileScreen(${tx}, ${ty})`);
    await page.touchscreen.tap(x, y);
  };
  const toast = page.locator('#toast');

  // Nobody holds it: a tap says what it is for.
  await ec(page, 'e.look(81, 106, 24)');
  await ground(81, 103);
  await expect(toast).toContainText('Tech Hospital: heals your soldiers near it');
  // One tap sends the Engineer in, and the building is marked in blue until then.
  await tap(byHospital);
  await ground(81, 103);
  await expect.poll(() => ec(page, 'e.targets()[2]')).toEqual([hospital]);
  await expect(toast).toContainText('Tech Hospital is yours', { timeout: 20_000 });
  await expect.poll(() => ec(page, `e.buildingList().map((b) => b[0])`)).toContain(hospital);
  // The message can come a picture before the units are drawn anew.
  await expect.poll(() => ec<number[]>(page, 'e.mine()')).not.toContain(byHospital);

  // Its panel: no Sell, a green circle, and Ability calls the Engineer out.
  await ground(81, 103);
  await expect(page.locator('#bp-name')).toHaveText('Tech Hospital');
  await expect(page.locator('#bp-status')).toContainText('heals your soldiers near it');
  await expect(page.locator('#bp-sell')).toBeHidden();
  expect(await ec(page, 'e.placingRange()')).not.toBeNull();
  await page.locator('[data-cmd="ability"]').click();
  await expect(toast).toContainText('Your Engineer left the Tech Hospital');
  await expect.poll(() => ec<number[]>(page, 'e.mine()')).toContain(byHospital);
  await expect(page.locator('#bpanel')).toBeHidden();

  // The other Engineer is told to repair the HQ.
  await ec(page, 'e.look(24, 164, 24)');
  const hp = (): Promise<number> => ec(page, 'e.buildingList()[0][3]');
  await tap(byHq);
  await ground(24, 162);
  await expect.poll(() => ec(page, 'e.targets()[2]')).toEqual([0]);
  const before = await hp();
  await expect.poll(hp, { timeout: 20_000 }).toBeGreaterThan(before + 60);
  expect(errors).toEqual([]);
});
