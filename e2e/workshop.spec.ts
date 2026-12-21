import { expect, test } from '@playwright/test';

const done = { layout: [], completed: true, best: { speed: 99, cost: 999, space: 99 }, bestLayouts: {}, skipped: false, hintStep: 0, lessonSeen: true };

test('the workshop sells looks: buy, use, and place a decoration on the map', async ({ page }) => {
  const save = {
    version: 4,
    levels: { 'd9-01': done, 'd9-02': done, 'd9-03': done },
    settings: { haptics: true, effects: true, music: true },
    lastLevel: null,
    credits: 6000,
    shifts: 3,
    workshop: { owned: [], floor: 'standard', rail: 'standard', decor: {} },
    scenes: ['intro'],
    delivered: 0,
  };
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('CapacitorStorage.nightfab.save', s);
      sessionStorage.setItem('seeded', '1');
    }
  }, JSON.stringify(save));
  await page.goto('/');
  await page.getByRole('button', { name: 'Workshop' }).click();
  await expect(page.locator('.workshop-credits')).toContainText('6,000');

  // Too expensive: disabled. Affordable: bought, then in use at once.
  await expect(page.getByRole('button', { name: 'Buy 8,000 cr: Chrome' })).toBeDisabled();
  await page.getByRole('button', { name: 'Buy 2,500 cr: Blueprint' }).click();
  await expect(page.locator('.workshop-credits')).toContainText('3,500');
  await expect(page.locator('.workshop-item', { hasText: 'Blueprint' }).getByRole('button')).toHaveText('In use');
  await page.locator('.workshop-item', { hasText: 'The company floor' }).getByRole('button', { name: /Use/ }).click();
  await expect(page.locator('.workshop-item', { hasText: 'Blueprint' }).getByRole('button')).toHaveText('Use');

  // A decoration: bought, then placed from the map.
  await page.getByRole('button', { name: 'Buy 3,000 cr: Neon sign' }).click();
  await page.getByRole('button', { name: 'Place: Neon sign' }).click();
  await expect(page.locator('.place-bar')).toContainText('Neon sign');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.workshop-credits')).toContainText('500');

  // Purchases survive a reload.
  await page.reload();
  await page.getByRole('button', { name: 'Workshop' }).click();
  await expect(page.getByRole('button', { name: 'Place: Neon sign' })).toBeVisible();
});
