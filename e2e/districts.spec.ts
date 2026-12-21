import { expect, test, type Page } from '@playwright/test';

const done = { layout: [], completed: true, best: { speed: 99, cost: 999, space: 99 }, bestLayouts: {}, skipped: false, hintStep: 0, lessonSeen: true };

async function seedDock9Done(page: Page): Promise<void> {
  const levels = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`d9-${String(i + 1).padStart(2, '0')}`, done]));
  const save = { version: 3, levels, settings: { haptics: true }, lastLevel: 'd9-10', credits: 900, shifts: 10 };
  await page.addInitScript((s) => localStorage.setItem('CapacitorStorage.nightfab.save', s), JSON.stringify(save));
}

test('after Dock 9 the map opens on Glass Row, with an arrow back to Dock 9', async ({ page }) => {
  await seedDock9Done(page);
  await page.goto('/');
  await expect(page.locator('.map-title h1')).toHaveText('Glass Row');
  await expect(page.getByRole('button', { name: 'Build Two floors' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Next district/ })).toHaveCount(0);

  const back = page.getByRole('button', { name: 'Previous district: Dock 9' });
  const box = await back.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(44);
  await back.click();
  await expect(page.locator('.map-title h1')).toHaveText('Dock 9');
  await expect(page.locator('.map-title p')).toHaveText(/10 of 10/);
  await page.getByRole('button', { name: 'Next district: Glass Row' }).click();
  await expect(page.locator('.map-title h1')).toHaveText('Glass Row');
});

test('a factory in a later district names its district and number', async ({ page }) => {
  await page.goto('/?level=cr-10');
  await expect(page.locator('.build-head h1')).toHaveText('The Crown');
  await expect(page.locator('.build-head .titles p')).toHaveText('Factory 10');
  await page.goto('/?level=cr-09');
  await expect(page.locator('.build-head .titles p')).toHaveText('The Crown, factory 9');
  for (const button of await page.getByRole('button').all()) {
    if (!(await button.isVisible())) continue;
    const b = await button.boundingBox();
    // Tray items scroll sideways; only check their height.
    expect(Math.round(b?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }
});

test('leaving a finished district plays its scene once, then it can be replayed', async ({ page }) => {
  await seedDock9Done(page);
  await page.goto('/?level=d9-10');
  await expect(page.locator('.brief b')).toHaveText('Pip');
  await page.getByRole('button', { name: 'Back' }).click();
  const scene = page.getByRole('dialog', { name: 'Dock 9' });
  await expect(scene).toBeVisible();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(scene).toHaveCount(0);
  await expect(page.locator('.map-title h1')).toHaveText('Glass Row');
  await page.locator('.map-label').first().click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Dock 9' }).click();
  await expect(scene).toBeVisible();
});
