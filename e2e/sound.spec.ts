import { expect, test, type Page } from '@playwright/test';
import { lightDrawing } from './light-drawing';

test.use({ storageState: lightDrawing });

interface SoundState {
  awake: boolean;
  cooked: number;
  bar: number;
  loops: string[];
}
const sound = (page: Page): Promise<SoundState> => page.evaluate('window.__ec.sound()') as Promise<SoundState>;

test('the first tap wakes the sound, volumes and captions are kept, and lines show as text', async ({ page, browserName }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?quick');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
  // What is said also shows as text, with or without sound.
  await expect(page.locator('#caption')).toContainText('Site office');
  expect((await sound(page)).awake).toBe(false);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const slider = (bus: string) => page.locator(`[data-volume="${bus}"]`);
  await expect(slider('music')).toHaveValue('60');
  // The browser of the iPad has no speakers on the test computer.
  if (browserName === 'chromium') {
    await expect.poll(async () => (await sound(page)).cooked, { timeout: 30_000 }).toBeGreaterThan(55);
    await expect.poll(async () => (await sound(page)).bar, { timeout: 15_000 }).toBeGreaterThan(0);
  }
  // A finger anywhere on a slider takes the knob along, also past its end.
  const drag = async (bus: string, from: number, to: number): Promise<void> => {
    const r = (await slider(bus).boundingBox())!;
    await page.mouse.move(r.x + r.width * from, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * to, r.y + r.height / 2, { steps: 4 });
    await page.mouse.up();
  };
  await drag('music', 0.6, -0.1);
  await drag('voices', 0.3, 1.1);
  await drag('effects', 0.9, 0.5);
  await expect(page.locator('#sound-settings output')).toHaveText(['Off', '50%', '100%']);
  await page.locator('[data-captions="off"]').click();
  await page.locator('#resume-btn').click();
  if (browserName === 'chromium') await expect.poll(async () => (await sound(page)).loops, { timeout: 10_000 }).toContain('wind');
  await page.reload();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(slider('music')).toHaveValue('0');
  await expect(slider('effects')).toHaveValue('50');
  await expect(slider('voices')).toHaveValue('100');
  await expect(page.locator('[data-captions="off"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#caption')).toBeHidden();
  expect(errors).toEqual([]);
});

test('the four volume steps of older versions become percentages', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ec-settings', '{"shadows":false,"detail":false,"fps30":true,"music":1,"effects":3,"voices":0}'));
  await page.goto('./?quick');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.locator('#sound-settings output')).toHaveText(['30%', '100%', 'Off']);
});
