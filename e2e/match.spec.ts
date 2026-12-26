import { expect, test, type Page } from '@playwright/test';
import { openSetup, pick, shows } from './setup';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

/** Base building: a match starts by default. */

interface Ec {
  worldMode(): string;
  buildings(): [string, number][];
  placingRange(): [number, number, number] | null;
  buildingList(): [number, string, number, number, number, number, number][];
  placement(): { type: number; tx: number; ty: number; ok: boolean } | null;
  tileScreen(tx: number, ty: number): [number, number];
  scrap(): number;
}

const ec = <T>(page: Page, fn: (ec: Ec) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__ec)`) as Promise<T>;

async function ready(page: Page): Promise<void> {
  await page.goto('./?quick');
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
  const [hx, hy] = await ec(page, (e) => e.tileScreen(23, 161));
  await tapAt(page, hx, hy);
  await expect.poll(() => ec(page, (e) => e.placement()?.ok)).toBe(false);
  await expect(page.locator('#place-text')).toContainText('in the way');
  await page.locator('#place-ok').click();
  await expect(page.locator('#toast')).toContainText('in the way');
  // Back to a spot that fits, then Place.
  const [fx, fy] = await ec(page, (e) => e.tileScreen(30, 162));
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

test('placing a defense shows how far it fires; other buildings show no circle', async ({ page }) => {
  test.setTimeout(60_000);
  await ready(page);
  await placeAndWait(page, 'generatorYard');
  await placeAndWait(page, 'workerCamp');
  await page.locator('#production-btn').click();
  await page.getByRole('tab', { name: 'Defenses' }).click();
  await page.locator('[data-building="pillbox"]').click();
  const circle = (await ec(page, (e) => e.placingRange()))!;
  expect(circle[2]).toBeGreaterThan(4);
  // It moves along with the building.
  const [x, y] = await ec(page, (e) => e.tileScreen(30, 168));
  await tapAt(page, x, y);
  await expect.poll(async () => (await ec(page, (e) => e.placingRange()))!.slice(0, 2)).not.toEqual(circle.slice(0, 2));
  await page.locator('#place-cancel').click();
  expect(await ec(page, (e) => e.placingRange())).toBeNull();
  await page.locator('#production-btn').click();
  await page.getByRole('tab', { name: 'Buildings' }).click();
  await page.locator('[data-building="generatorYard"]').click();
  expect(await ec(page, (e) => e.placingRange())).toBeNull();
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

test('the skirmish screen starts a match as it was set up, and keeps the choices', async ({ page }) => {
  test.setTimeout(90_000);
  await ready(page);
  await openSetup(page);
  // All of it is on the screen without scrolling.
  for (const id of ['#mm-start', '#su-back', '[data-option="instant"]', '#su-credits', '#su-picture']) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
  await page.locator('[data-row="0"] [data-pick="Side"]').click();
  await expect(page.locator('.pick-list [role="option"]')).toHaveText(['Civil Engineering', 'Mechanical Engineering', 'Electrical Engineering', 'Chemical Engineering']);
  // A tap beside the list closes it and nothing else.
  await page.locator('#su-back').click({ force: true });
  await expect(page.locator('.pick-list')).toHaveCount(0);
  await expect(page.locator('#setup')).toBeVisible();
  await pick(page, 'Side', 'Mechanical', 0);
  await pick(page, 'Side', 'Electrical', 1);
  await expect(shows(page, 'Player', 1)).toContainText('EnemyModerate');
  await pick(page, 'Player', 'Hard', 1);
  // Colors and starts swap when they are taken.
  await pick(page, 'Color', 'Red', 0);
  await expect(shows(page, 'Color', 1)).toHaveAttribute('data-value', '3');
  await page.locator('[data-start="1"]').click();
  await expect(shows(page, 'Start', 0)).toHaveText('2');
  await expect(shows(page, 'Start', 1)).toHaveText('1');
  // On one team there is nobody to fight.
  await pick(page, 'Team', 'Alpha', 1);
  await expect(page.locator('#mm-start')).toBeDisabled();
  await expect(shows(page, 'Player', 1)).toContainText('Ally');
  await pick(page, 'Team', 'Gamma', 1);
  await expect(page.locator('#mm-start')).toBeEnabled();
  const credits = page.locator('#su-credits .stops');
  const at = (await credits.boundingBox())!;
  await page.mouse.click(at.x + at.width - 14, at.y + at.height / 2);
  await expect(page.locator('#su-credits-now')).toHaveText('20,000');
  await page.locator('#mm-start').click();
  await expect.poll(() => ec(page, (e) => e.buildings())).toEqual([['assemblyHall', 3]]);
  await expect(page.locator('#scrap')).toContainText('20,000');
  await page.locator('#production-btn').click();
  await expect(page.locator('[data-building="combustionPlant"]')).toBeVisible();
  await openSetup(page);
  await expect(shows(page, 'Side', 1)).toContainText('Electrical');
  await expect(shows(page, 'Player', 1)).toContainText('Hard');
  await pick(page, 'Side', 'Electrical', 0);
  await page.locator('#mm-start').click();
  await expect.poll(() => ec(page, (e) => e.buildings())).toEqual([['mainSubstation', 3]]);
});

for (const [side, hq] of [
  ['Electrical', 'mainSubstation'],
  ['Chemical', 'processControlCenter'],
] as const) {
  test(`the app opens with a running match when ${side} was played last and nothing is saved`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(
      (faction) => localStorage.setItem('ec-settings', JSON.stringify({ shadows: false, detail: false, fps30: true, faction })),
      side === 'Electrical' ? 2 : 3,
    );
    await ready(page);
    await expect.poll(() => ec(page, (e) => e.buildings())).toEqual([[hq, 3]]);
    expect(errors).toEqual([]);
  });
}

test('a match with every option on runs, saves and carries on', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  await openSetup(page);
  await pick(page, 'Map', 'Canyon Crossing');
  for (const option of ['short', 'crates', 'allyBuild', 'bridges', 'instant']) await page.locator(`[data-option="${option}"]`).click();
  await expect(page.locator('[data-option="instant"]')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[data-option="crates"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#su-speed .stops').press('ArrowRight');
  await expect(page.locator('#su-speed-now')).toHaveText('Fast');
  await page.locator('#mm-start').click();
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 20_000 }).toBeGreaterThan(60);
  await page.evaluate('window.__ec.save()');
  await expect.poll(() => page.locator('body').getAttribute('data-saved-tick')).not.toBeNull();
  await page.reload();
  await page.locator('#mm-continue').click();
  await expect.poll(() => page.locator('body').getAttribute('data-reload'), { timeout: 15_000 }).toBe('pass');
  expect(errors).toEqual([]);
});

test('Electrical: spare power shows its bonus, and one stroke places a line of fence pylons', async ({ page }) => {
  test.setTimeout(60_000);
  await ready(page);
  await openSetup(page);
  await pick(page, 'Side', 'Electrical', 0);
  await page.locator('#mm-start').click();
  await expect.poll(() => ec(page, (e) => e.buildings())).toEqual([['mainSubstation', 3]]);
  await placeAndWait(page, 'turbinePlant');
  await expect(page.locator('#power-text')).toHaveText('Power 0 / 150 · fire +15%');
  await page.locator('#production-btn').click();
  await page.getByRole('tab', { name: 'Defenses' }).click();
  await page.locator('[data-building="fencePylon"]').click();
  const start = (await ec(page, (e) => e.placement()))!;
  const [x, y] = await page.evaluate(([tx, ty]) => (window as unknown as { __ec: { tileScreen(x: number, y: number): [number, number] } }).__ec.tileScreen(tx!, ty!), [start.tx, start.ty]);
  await tapAt(page, x, y);
  await expect(page.locator('#place-text')).toContainText('Fence Pylon: 1 pylon, 100 Scrap');
  await page.locator('#place-cancel').click();
});

// ---- 3b: production, rally, sell, walls, minimap ----

interface Ec3 extends Ec {
  /** [id, catalog id, state, HP, queue length, centre tile x, centre tile y] */
  buildingList(): [number, string, number, number, number, number, number][];
  selectedBuilding(): number;
  rally(id: number): [number, number];
  unitRoles(): Record<string, number>;
  camera(): { x: number; z: number };
}

const ec3 = <T>(page: Page, fn: (ec: Ec3) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__ec)`) as Promise<T>;

/** Places a building where the menu first puts it, and waits for it to be finished. */
async function placeAndWait(page: Page, id: string, tab = 'Buildings'): Promise<void> {
  await page.locator('#production-btn').click();
  await page.getByRole('tab', { name: tab }).click();
  await page.locator(`[data-building="${id}"]`).click();
  await expect.poll(() => ec(page, (e) => e.placement()?.ok)).toBe(true);
  await page.locator('#place-ok').click();
  await expect
    .poll(() => page.evaluate(`window.__ec.buildings().some((b) => b[0] === '${id}' && b[1] === 3)`), { timeout: 45_000 })
    .toBe(true);
}

/** A one-finger touch drag on an element, in page points, in a few steps. */
async function dragAt(page: Page, sel: string, x0: number, y0: number, x1: number, y1: number): Promise<void> {
  await page.evaluate(
    ([sel, x0, y0, x1, y1]) => {
      const el = document.querySelector(sel)!;
      const send = (type: string, x: number, y: number) =>
        el.dispatchEvent(
          new PointerEvent(type, { pointerId: 2, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true }),
        );
      send('pointerdown', x0, y0);
      for (let k = 1; k <= 8; k++) send('pointermove', x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8);
      send('pointerup', x1, y1);
    },
    [sel, x0, y0, x1, y1] as const,
  );
}

/** Starts a drag on the battlefield, says whether the selection box is hidden during it, and lets go. */
async function dragHalf(page: Page, x0: number, y0: number, x1: number, y1: number): Promise<boolean> {
  return page.evaluate(
    ([x0, y0, x1, y1]) => {
      const el = document.getElementById('game')!;
      const send = (type: string, x: number, y: number) =>
        el.dispatchEvent(
          new PointerEvent(type, { pointerId: 3, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true }),
        );
      send('pointerdown', x0, y0);
      for (let k = 1; k <= 4; k++) send('pointermove', x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8);
      const hidden = document.getElementById('box')!.hidden === true;
      send('pointerup', (x0 + x1) / 2, (y0 + y1) / 2);
      return hidden;
    },
    [x0, y0, x1, y1] as const,
  );
}

async function tapBuilding(page: Page, id: string): Promise<number> {
  const b = (await ec3(page, (e) => e.buildingList())).find((x) => x[1] === id)!;
  const [x, y] = await page.evaluate(([tx, ty]) => (window as unknown as { __ec: Ec }).__ec.tileScreen(tx, ty), [b[5], b[6]] as const);
  await tapAt(page, x, y);
  return b[0];
}

test('tap a barracks: queue Demolition Crews, set the rally point, then sell it', async ({ page }) => {
  test.setTimeout(90_000);
  await ready(page);
  await placeAndWait(page, 'generatorYard');
  await placeAndWait(page, 'workerCamp');
  const camp = await tapBuilding(page, 'workerCamp');
  await expect(page.locator('#bpanel')).toBeVisible();
  await expect(page.locator('#bp-name')).toHaveText('Worker Camp');
  expect(await ec3(page, (e) => e.selectedBuilding())).toBe(camp);
  // Training goes on meanwhile, so on a slow machine a few may already be out: counts are ranges.
  const slots = page.locator('#bp-queue button');
  const batch = (n: number) => page.locator(`#bpanel [data-batch="${n}"]`).click();
  await batch(20);
  await page.locator('#bp-units [data-unit="demolitionCrew"]').click();
  await expect(slots.first()).toContainText(/^(1[5-9]|20)× Demolition Crew/);
  // Twenty Hardhats with one tap wait behind them, untouched, then come off with one tap.
  await page.locator('#bp-units [data-unit="hardhat"]').click();
  await expect(slots.nth(1)).toContainText('20× Hardhat');
  await slots.nth(1).click();
  await expect(page.locator('#bp-queue button:not([disabled])')).toHaveCount(1);
  // Take five Demolition Crews off, then the rest.
  await batch(5);
  await slots.first().click();
  await expect(slots.first()).toContainText(/^(9|1[0-5])× Demolition Crew/);
  await batch(20);
  await slots.first().click();
  await expect(page.locator('#bp-queue button:not([disabled])')).toHaveCount(0);
  const out = await ec3(page, (e) => e.unitRoles().tank ?? 0);
  await batch(1);
  await page.locator('#bp-units [data-unit="demolitionCrew"]').click();
  // Tap the ground: the rally point.
  const [gx, gy] = await ec(page, (e) => e.tileScreen(28, 168));
  await tapAt(page, gx, gy);
  await expect.poll(() => ec3(page, (e) => e.rally(e.selectedBuilding())[0])).toBeGreaterThan(28 * 1024);
  await expect.poll(() => ec3(page, (e) => e.unitRoles().tank ?? 0), { timeout: 30_000 }).toBe(out + 1);
  await expect(page.locator('#toast')).toContainText('Demolition Crew ready');
  // Sell: the first tap asks, the second sells for half the price.
  const before = await ec(page, (e) => e.scrap());
  await page.locator('#bp-sell').click();
  await expect(page.locator('#bp-sell')).toContainText('Tap again to sell (+160)');
  await page.locator('#bp-sell').click();
  await expect(page.locator('#bpanel')).toBeHidden();
  await expect.poll(() => ec(page, (e) => e.scrap())).toBeGreaterThanOrEqual(before + 160);
  await expect(page.locator('#toast')).toContainText('Worker Camp sold: +160 Scrap');
});

test('the Units tab says what each unit needs; there are no builders', async ({ page }) => {
  test.setTimeout(60_000);
  await ready(page);
  await page.locator('#production-btn').click();
  await page.getByRole('tab', { name: 'Units' }).click();
  await expect(page.locator('[data-unit="dumpHauler"]')).toContainText('Needs Heavy Equipment Depot');
  await expect(page.locator('[data-unit="testTank"]')).toHaveCount(0);
  await expect(page.locator('[data-unit="hardhat"]')).toContainText('Needs Worker Camp');
  await expect(page.locator('[data-unit="surveyor"]')).toHaveCount(0);
  expect(await ec3(page, (e) => e.unitRoles())).toEqual({});
});

test('draw a wall by dragging, with no selection box, and it goes up', async ({ page }) => {
  test.setTimeout(60_000);
  await ready(page);
  await placeAndWait(page, 'generatorYard');
  await page.locator('#production-btn').click();
  await page.getByRole('tab', { name: 'Defenses' }).click();
  await page.locator('[data-building="concreteWall"]').click();
  await expect(page.locator('#place-bar')).toBeVisible();
  const [ax, ay] = await ec(page, (e) => e.tileScreen(20, 168));
  const [bx, by] = await ec(page, (e) => e.tileScreen(25, 168));
  // Half-way through the drag, no selection box shows.
  expect(await dragHalf(page, ax, ay, bx, by)).toBe(true);
  await dragAt(page, '#game', ax, ay, bx, by);
  await expect(page.locator('#place-text')).toContainText('6 segments, 144 Scrap');
  await page.locator('#place-ok').click();
  await expect
    .poll(() => page.evaluate(`window.__ec.buildings().filter((b) => b[0] === 'concreteWall' && b[1] === 3).length`), { timeout: 30_000 })
    .toBe(6);
});

test('the minimap is dark until a Survey Tower stands, then a tap there moves the view', async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  await expect(page.locator('#minimap')).toBeVisible();
  await expect.poll(() => page.locator('body').getAttribute('data-minimap')).toBe('dark');
  await placeAndWait(page, 'generatorYard');
  await placeAndWait(page, 'batchingPlant');
  await placeAndWait(page, 'surveyTower');
  await expect.poll(() => page.locator('body').getAttribute('data-minimap')).toBe('on');
  const box = (await page.locator('#minimap').boundingBox())!;
  // The top-right corner of the minimap is the far corner of the map.
  const [mx, my] = [box.x + box.width * 0.85, box.y + box.height * 0.15];
  await dragAt(page, '#minimap', mx, my, mx, my);
  const cam = await ec3(page, (e) => e.camera());
  expect(cam.x).toBeGreaterThan(100);
  expect(cam.z).toBeLessThan(30);
});

// ---- 3c: saving ----

test('a saved match comes back with Continue after the app is closed, and passes the reload check', async ({ page }) => {
  test.setTimeout(60_000);
  await ready(page);
  await placeAndWait(page, 'generatorYard');
  const before = await ec(page, (e) => e.buildings());
  await page.evaluate('window.__ec.save()');
  await expect.poll(() => page.locator('body').getAttribute('data-saved-tick')).not.toBeNull();
  const savedTick = Number(await page.locator('body').getAttribute('data-saved-tick'));
  // Close and open the app again.
  await page.reload();
  await expect(page.locator('#main-menu')).toBeVisible();
  await expect(page.locator('#mm-resume')).toBeHidden();
  await expect(page.locator('#mm-continue')).toContainText('ContinueCivil, ');
  // Leaving the app now must not replace the save with the new match behind the menu.
  await page.evaluate('window.__ec.save()');
  await page.waitForTimeout(300);
  expect(await page.locator('body').getAttribute('data-saved-tick')).toBeNull();
  await page.locator('#mm-continue').click();
  await expect.poll(() => page.locator('body').getAttribute('data-reload')).toBe('pass');
  await expect(page.locator('#toast')).toContainText('reload check passed');
  await expect.poll(() => ec(page, (e) => e.buildings())).toEqual(before);
  expect(Number(await page.locator('body').getAttribute('data-tick'))).toBeGreaterThanOrEqual(savedTick);
  // The match carries on: Scrap and power as they were.
  await expect(page.locator('#econ')).toContainText('Power 0 / 100');
});

test('repair a building from its panel, and an attacked enemy building is marked red', async ({ page }) => {
  test.setTimeout(60_000);
  await ready(page);
  await placeAndWait(page, 'generatorYard');
  await placeAndWait(page, 'workerCamp');
  await page.evaluate(`(() => {
    const e = window.__ec;
    const camp = e.buildingList().find((b) => b[1] === 'workerCamp')[0];
    const unit = Number(e.unitType('hardhat'));
    e.command({ kind: 10, units: [], target: camp, unit });
  })()`);
  await expect.poll(() => page.evaluate('window.__ec.mine().length'), { timeout: 20_000 }).toBe(1);
  // Force fire at the power plant: it is hurt, and marked red while the soldier is selected.
  const yard = (await ec3(page, (e) => e.buildingList())).find((b) => b[1] === 'generatorYard')!;
  await page.locator('[data-cmd="allOnScreen"]').first().click();
  await page.evaluate(([tx, ty]) => {
    const e = (window as unknown as { __ec: { mine(): number[]; command(c: object): void } }).__ec;
    e.command({ kind: 6, units: e.mine(), x: tx * 1024, y: ty * 1024 });
  }, [yard[5], yard[6]] as const);
  await expect.poll(() => page.evaluate('window.__ec.targets()[0]')).toEqual([yard[0]]);
  const hp = async () => (await ec3(page, (e) => e.buildingList())).find((b) => b[1] === 'generatorYard')![3];
  await expect.poll(hp, { timeout: 20_000 }).toBeLessThan(yard[3]);
  await page.evaluate('window.__ec.command({ kind: 2, units: window.__ec.mine() })');
  await expect.poll(() => page.evaluate('window.__ec.targets()[0]')).toEqual([]);
  await tapBuilding(page, 'generatorYard');
  await page.locator('#bp-repair').click();
  await expect.poll(hp, { timeout: 20_000 }).toBe(yard[3]);
});

test('a repair building shows its circle while placing and when selected, and its card says what it does', async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  for (const b of ['generatorYard', 'workerCamp', 'batchingPlant', 'heavyEquipmentDepot']) await placeAndWait(page, b);
  await page.locator('#production-btn').click();
  await page.getByRole('tab', { name: 'Buildings' }).click();
  const card = page.locator('[data-building="motorPool"]');
  await expect(card).toContainText('repairs vehicles near it');
  await card.click();
  expect((await ec(page, (e) => e.placingRange()))![2]).toBe(9);
  await page.locator('#place-ok').click();
  await expect.poll(() => ec(page, (e) => e.buildings().find((b) => b[0] === 'motorPool')?.[1]), { timeout: 30_000 }).toBe(3);
  expect(await ec(page, (e) => e.placingRange())).toBeNull();
  const [x, y] = await ec(page, (e) => {
    const b = e.buildingList().find((k) => k[1] === 'motorPool')!;
    return e.tileScreen(b[5], b[6]);
  });
  await tapAt(page, x, y);
  await expect(page.locator('#bp-status')).toContainText('repairs vehicles near it');
  await expect.poll(async () => (await ec(page, (e) => e.placingRange()))?.[2]).toBe(9);
});

test('Hardhats dig in with Ability, go into a Pillbox with a tap, and come out again', async ({ page }) => {
  test.setTimeout(90_000);
  await ready(page);
  await placeAndWait(page, 'generatorYard');
  await placeAndWait(page, 'workerCamp');
  await placeAndWait(page, 'pillbox', 'Defenses');
  await page.evaluate(`(() => {
    const e = window.__ec;
    const camp = e.buildingList().find((b) => b[1] === 'workerCamp')[0];
    e.command({ kind: 10, units: [], target: camp, unit: Number(e.unitType('hardhat')), count: 2 });
  })()`);
  await expect.poll(() => page.evaluate('window.__ec.mine().length'), { timeout: 30_000 }).toBe(2);
  const ability = page.locator('[data-cmd="ability"]');
  const all = page.locator('[data-cmd="allOnScreen"]');
  await all.dblclick();
  await expect(ability).toHaveText('Dig in');
  await ability.click();
  await expect(ability).toContainText('Get up');
  expect(await page.evaluate('window.__ec.mine().every((u) => (window.__ec.state(u) & 4) !== 0)')).toBe(true);
  // Dug in or not, a tap on the Pillbox sends them in; they leave the selection.
  const box = await tapBuilding(page, 'pillbox');
  // On the way, the Pillbox is marked in blue.
  await expect.poll(() => page.evaluate('window.__ec.targets()[2]')).toEqual([box]);
  await expect.poll(() => page.evaluate(`window.__ec.inside(${box})`), { timeout: 30_000 }).toBe(2);
  await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(0);
  await expect(page.locator('body')).toHaveAttribute('data-selected', '0');
  await tapBuilding(page, 'pillbox');
  await expect(page.locator('#bp-status')).toContainText('2 of 12 soldiers inside');
  expect(await page.evaluate('window.__ec.targets()[2]')).toEqual([]);
  await expect(ability).toHaveText('Unload');
  await ability.click();
  await expect.poll(() => page.evaluate('window.__ec.mine().length')).toBe(2);
  await expect(page.locator('#bp-status')).toContainText('0 of 12');
});

test('a construction can be paused and carried on with, and a repair too, or cancelled', async ({ page }) => {
  test.setTimeout(200_000);
  await ready(page);
  await page.locator('#production-btn').click();
  await page.locator('[data-building="generatorYard"]').click();
  await page.locator('#place-ok').click();
  await expect.poll(async () => (await ec3(page, (e) => e.buildingList())).some((b) => b[1] === 'generatorYard')).toBe(true);
  await tapBuilding(page, 'generatorYard');
  const [status, pause, cancel] = [page.locator('#bp-status'), page.locator('#bp-pause'), page.locator('#bp-stop')];
  await expect(page.locator('#bp-repair')).toBeHidden();
  await expect(page.locator('#bp-sell')).toHaveText('Cancel site');
  await pause.click();
  await expect(pause).toHaveText('Continue');
  await expect(status).toContainText('paused');
  const still = await ec(page, (e) => e.scrap());
  await page.waitForTimeout(700);
  expect(await ec(page, (e) => e.scrap())).toBe(still);
  // A slow press, over several updates: the button must not be redrawn under the finger, or Safari can drop the tap.
  await pause.evaluate((b) => ((window as unknown as { __label: ChildNode | null }).__label = b.firstChild));
  await pause.hover();
  await page.mouse.down();
  await page.waitForTimeout(500);
  expect(await pause.evaluate((b) => b.firstChild === (window as unknown as { __label: ChildNode | null }).__label)).toBe(true);
  await page.mouse.up();
  await expect.poll(async () => (await ec3(page, (e) => e.buildingList())).find((b) => b[1] === 'generatorYard')?.[2], { timeout: 30_000 }).toBe(3);
  await expect(pause).toBeHidden();
  await expect(cancel).toBeHidden();
  // Hurt it with a soldier's Force fire, then repair it.
  await placeAndWait(page, 'workerCamp');
  await page.evaluate(`(() => {
    const e = window.__ec;
    const camp = e.buildingList().find((b) => b[1] === 'workerCamp')[0];
    e.command({ kind: 10, units: [], target: camp, unit: Number(e.unitType('hardhat')), count: 5 });
  })()`);
  await expect.poll(() => page.evaluate('window.__ec.mine().length'), { timeout: 40_000 }).toBe(5);
  const list = async () => (await ec3(page, (e) => e.buildingList())).find((b) => b[1] === 'generatorYard')!;
  const whole = await list();
  await page.evaluate(([tx, ty]) => {
    const e = (window as unknown as { __ec: { mine(): number[]; command(c: object): void } }).__ec;
    e.command({ kind: 6, units: e.mine(), x: tx * 1024, y: ty * 1024 });
  }, [whole[5], whole[6]] as const);
  await expect.poll(async () => (await list())[3], { timeout: 90_000 }).toBeLessThan(whole[3] * 0.5);
  await page.evaluate('window.__ec.command({ kind: 2, units: window.__ec.mine() })');
  await tapBuilding(page, 'generatorYard');
  await page.locator('#bp-repair').click();
  await expect(cancel).toBeVisible();
  await page.waitForTimeout(750);
  await pause.click();
  await expect(status).toContainText('paused');
  await pause.click();
  await expect(status).not.toContainText('paused');
  await pause.click();
  await cancel.click();
  await expect(page.locator('#bp-repair')).toBeVisible();
  await expect(cancel).toBeHidden();
  expect((await list())[3]).toBeLessThan(whole[3]);
});
