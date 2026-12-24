import { expect, type Page } from '@playwright/test';

/** Opens the skirmish screen from the match. */
export async function openSetup(page: Page): Promise<void> {
  await page.locator('#main-menu-btn').click();
  await page.locator('#mm-skirmish').click();
  await expect(page.locator('#setup')).toBeVisible();
}

/** Picks `label` from one of its lists: of player `row` (0 is you), or of the whole match. */
export async function pick(page: Page, name: string, label: string, row?: number): Promise<void> {
  const list = `[data-pick="${name}"]`;
  await page.locator(row === undefined ? `#setup ${list}` : `[data-row="${row}"] ${list}`).click();
  await page.locator('.pick-list [role="option"]').filter({ hasText: label }).first().click();
  await expect(page.locator('.pick-list')).toHaveCount(0);
}

/** What a list of player `row` shows. */
export const shows = (page: Page, name: string, row: number): ReturnType<Page['locator']> => page.locator(`[data-row="${row}"] [data-pick="${name}"]`);
