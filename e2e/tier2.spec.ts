import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Tier 2 on screen: what needs a lab, the EMP Van's Pulse and the Capacitor Bank's Surge. */

type Building = [number, string, number, number, number, number];

const ec = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`((e) => ${fn})(window.__ec)`) as Promise<T>;
/** Continues the saved match, and waits until the units on screen are the save's and no longer those of the match the app opens with. */
async function continueSave(page: Page, units: number): Promise<number[]> {
  await page.locator('#mm-continue').click();
  await expect(page.locator('#main-menu')).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-reload', 'pass');
  // The opening match has a harvester; the saves here have none.
  await expect.poll(() => ec(page, '[e.mine().length, e.unitRoles().harvester ?? 0]')).toEqual([units, 0]);
  return ec<number[]>(page, 'e.mine()');
}
/** Switched off by a pulse (STATE_OFF). */
const OFF = 128;

test('Electrical: the EMP Van needs its lab, Pulse stops the tanks near it, and Surge has to recharge', async ({ page }) => {
  test.setTimeout(90_000);
  // An Electrical base with a Capacitor Bank but no lab, and an EMP Van beside three enemy tanks.
  const save = readFileSync(new URL('./fixtures/tier2-base.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.17.0","save":${s}}`);
  }, save);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  const [van] = (await continueSave(page, 1)) as [number];

  // Pulse.
  const buildings = await ec<Building[]>(page, 'e.buildingsOf(0)');
  await ec(page, 'e.look(33, 148, 24)');
  await expect.poll(() => ec<number[] | null>(page, `e.unitScreen(${van})`)).not.toBeNull();
  const [vx, vy] = await ec<[number, number]>(page, `e.unitScreen(${van})`);
  await page.touchscreen.tap(vx, vy);
  const ability = page.locator('[data-cmd="ability"]');
  await expect(ability).toHaveText('Pulse');
  await ability.click();
  await expect(ability).toContainText(/Pulse \d+ s/);
  await expect.poll(() => ec(page, `e.enemiesOnScreen().filter((u) => e.state(u) & ${OFF}).length`)).toBe(3);

  // The lab is missing, so the van can't be ordered again.
  await page.locator('#production-btn').click();
  await page.locator('[data-tab="units"]').click();
  await expect(page.locator('#cards [data-unit="empVan"]')).toContainText('Needs Power Electronics Lab');
  await page.locator('#cards [data-unit="empVan"]').click();
  await expect(page.locator('#toast')).toContainText('Needs Power Electronics Lab');
  await page.locator('#production-btn').click();

  // Surge.
  const bank = buildings.find((b) => b[1] === 'capacitorBank')!;
  await ec(page, `e.look(${bank[4]}, ${bank[5]}, 24)`);
  const [bx, by] = await ec<[number, number]>(page, `e.tileScreen(${bank[4]}, ${bank[5]})`);
  await page.touchscreen.tap(bx, by);
  await expect.poll(() => ec(page, 'e.selectedBuilding()')).toBe(bank[0]);
  await expect(ability).toHaveText('Surge');
  await ability.click();
  await expect(ability).toContainText(/Surge 1\d\d s/);
  await expect(page.locator('#power-text')).toContainText(/Surge \d+ s/);
  expect(errors).toEqual([]);
});

test('Mechanical: a Recovery Rig turns wrecks into Scrap, and the Machine Shop researches', async ({ page }) => {
  test.setTimeout(90_000);
  // A Mechanical base with a Machine Shop, and a Recovery Rig beside four wrecks.
  const save = readFileSync(new URL('./fixtures/tier2-mech.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.18.0","save":${s}}`);
  }, save);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  await continueSave(page, 2);

  // The four wrecks hold a quarter of two Compactors and two Concrete Pumpers.
  await expect.poll(() => ec(page, 'e.wrecks()')).toBe(4);
  await expect.poll(() => ec(page, 'e.wrecks()'), { timeout: 40_000 }).toBe(0);
  expect(await ec(page, 'e.scrap()')).toBe(5000 + 2 * 300 + 2 * 225);

  const shop = (await ec<Building[]>(page, 'e.buildingsOf(0)')).find((b) => b[1] === 'machineShop')!;
  await ec(page, `e.look(${shop[4]}, ${shop[5]}, 24)`);
  const [x, y] = await ec<[number, number]>(page, `e.tileScreen(${shop[4]}, ${shop[5]})`);
  await page.touchscreen.tap(x, y);
  const armor = page.locator('[data-upgrade="platedArmor"]');
  await expect(armor).toContainText('+20% health');
  await armor.click();
  await expect(armor).toContainText(/\d+%\s*Stop/);
  await armor.click();
  await expect(armor).toContainText('1000');
  await expect.poll(() => ec(page, 'e.scrap()')).toBe(6050);
  expect(errors).toEqual([]);
});

test('Civil: a Sky Crane lifts a tank, sets it down, and drops a Pillbox', async ({ page }) => {
  test.setTimeout(90_000);
  // A Civil base with a Helipad, a Compactor, and a Sky Crane near it.
  const save = readFileSync(new URL('./fixtures/tier2-air.json', import.meta.url), 'utf8');
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ec-save')) localStorage.setItem('ec-save', `{"savedAt":1,"version":"0.19.0","save":${s}}`);
  }, save);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  const [tank, crane] = (await continueSave(page, 2)) as [number, number];
  await ec(page, 'e.look(35, 151, 24)');
  const tap = async (u: number): Promise<void> => {
    await expect.poll(() => ec<number[] | null>(page, `e.unitScreen(${u})`)).not.toBeNull();
    const [x, y] = await ec<[number, number]>(page, `e.unitScreen(${u})`);
    await page.touchscreen.tap(x, y);
  };
  // The tank drives under the crane and hangs there.
  await tap(tank);
  await tap(crane);
  await expect.poll(() => ec<number[]>(page, 'e.mine()'), { timeout: 20_000 }).not.toContain(tank);
  await tap(crane);
  const unload = page.locator('#unload-btn');
  await expect(unload).toHaveText('Unload 1 vehicle');
  await unload.click();
  await expect.poll(() => ec<number[]>(page, 'e.mine()')).toContain(tank);
  await expect(unload).toBeHidden();

  // The Pillbox, right below it.
  const ability = page.locator('[data-cmd="ability"]');
  await expect(ability).toHaveText('Pillbox');
  await ability.click();
  await expect.poll(() => ec<Building[]>(page, 'e.buildingsOf(0)').then((all) => all.filter((b) => b[1] === 'pillbox').length)).toBe(1);
  expect(await ec(page, 'e.scrap()')).toBe(4600);
  await expect(ability).toContainText(/Pillbox \d+ s/);
  await ability.click();
  await expect(page.locator('#toast')).toContainText('Helipad');
  expect(errors).toEqual([]);
});
