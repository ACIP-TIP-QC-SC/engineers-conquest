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
  await page.goto('./');
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick')), { timeout: 10_000 }).toBeGreaterThan(5);
  // What is said also shows as text, with or without sound.
  await expect(page.locator('#caption')).toContainText('Site office');
  expect((await sound(page)).awake).toBe(false);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.locator('[data-volume="music"][data-level="2"]')).toHaveAttribute('aria-pressed', 'true');
  // The browser of the iPad has no speakers on the test computer.
  if (browserName === 'chromium') {
    await expect.poll(async () => (await sound(page)).cooked, { timeout: 30_000 }).toBeGreaterThan(55);
    await expect.poll(async () => (await sound(page)).bar, { timeout: 15_000 }).toBeGreaterThan(0);
  }
  await page.locator('[data-volume="music"][data-level="0"]').click();
  await page.locator('[data-volume="voices"][data-level="3"]').click();
  await page.locator('[data-captions="off"]').click();
  await page.locator('#resume-btn').click();
  if (browserName === 'chromium') await expect.poll(async () => (await sound(page)).loops, { timeout: 10_000 }).toContain('wind');
  await page.reload();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.locator('[data-volume="music"][data-level="0"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-volume="effects"][data-level="2"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-volume="voices"][data-level="3"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-captions="off"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#caption')).toBeHidden();
  expect(errors).toEqual([]);
});
