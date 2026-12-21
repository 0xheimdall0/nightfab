import { expect, test } from '@playwright/test';

const done = { layout: [], completed: true, best: { speed: 99, cost: 999, space: 99 }, bestLayouts: {}, skipped: false, hintStep: 0, lessonSeen: true };

function seed(levels: Record<string, unknown>) {
  return JSON.stringify({
    version: 5,
    levels,
    settings: { haptics: true, effects: false, music: false },
    lastLevel: null,
    credits: 100,
    shifts: 10,
    workshop: { owned: [], floor: 'standard', rail: 'standard', decor: {} },
    scenes: ['intro', 'd9'],
    delivered: 0,
    contracts: { kits: {} },
  });
}

const dock9 = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`d9-${String(i + 1).padStart(2, '0')}`, done]));

test('contracts stay locked until Dock 9 is done', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('CapacitorStorage.nightfab.save', s), seed({ 'd9-01': done }));
  await page.goto('/');
  await page.getByRole('button', { name: /^Contracts/ }).click();
  await expect(page.locator('.map .dispatch')).toContainText('Contracts open once');
});

test('a contract is taken, built from the hint, paid, and the next one is offered', async ({ page }) => {
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('CapacitorStorage.nightfab.save', s);
      sessionStorage.setItem('seeded', '1');
    }
  }, seed(dock9));
  await page.goto('/');
  await page.getByRole('button', { name: 'Contracts', exact: true }).click();
  await expect(page.locator('.contract-card')).toContainText('Contract 1');
  const title = await page.locator('.contract-card h2').textContent();
  await page.getByRole('button', { name: 'Take contract 1' }).click();
  await expect(page.locator('.build-head h1')).toHaveText(title!);
  await expect(page.locator('.build-head')).toContainText('Contract 1');

  await page.getByRole('button', { name: 'Hint' }).click();
  await page.getByRole('button', { name: 'Show a working factory' }).click();
  await page.getByRole('button', { name: 'Use this factory' }).click();
  await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByText('Order delivered')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.shift-line')).toContainText('Shift complete');
  await page.getByRole('button', { name: 'Next contract' }).click();
  await expect(page.locator('.build-head')).toContainText('Contract 2');

  // Back on the list, contract 1 is finished and stays the same after a reload.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'Take contract 2' })).toBeVisible();
  await expect(page.locator('.contract-row', { hasText: title! })).toContainText('Contract 1');
  await page.reload();
  await page.getByRole('button', { name: 'Contracts', exact: true }).click();
  await expect(page.locator('.contract-row', { hasText: title! })).toBeVisible();
});

test('once every factory is online, the big map button takes the next contract', async ({ page }) => {
  const levels: Record<string, unknown> = {};
  for (const d of ['d9', 'gr', 'sp', 'cr', 'sw']) for (let i = 1; i <= 10; i++) levels[`${d}-${String(i).padStart(2, '0')}`] = done;
  await page.addInitScript((s) => localStorage.setItem('CapacitorStorage.nightfab.save', s), seed(levels));
  await page.goto('/');
  await page.getByRole('button', { name: 'Take contract 1' }).click();
  await expect(page.locator('.build-head')).toContainText('Contract 1');
});

test('hard contracts: switch to Hard, take one, finish it with the hint', async ({ page }) => {
  const levels: Record<string, unknown> = {};
  for (const d of ['d9', 'gr', 'sp', 'cr']) for (let i = 1; i <= 10; i++) levels[`${d}-${String(i).padStart(2, '0')}`] = done;
  await page.addInitScript((s) => localStorage.setItem('CapacitorStorage.nightfab.save', s), seed(levels));
  await page.goto('/');
  await page.getByRole('button', { name: 'Contracts', exact: true }).click();
  await page.getByRole('button', { name: 'Hard', exact: true }).click();
  await expect(page.locator('.contract-card')).toContainText('Hard contract 1');
  await page.getByRole('button', { name: 'Take hard contract 1' }).click();
  await expect(page.locator('.build-head')).toContainText('Hard contract 1');
  await page.getByRole('button', { name: 'Hint' }).click();
  await page.getByRole('button', { name: 'Show a working factory' }).click();
  await page.getByRole('button', { name: 'Use this factory' }).click();
  await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByText('Order delivered')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Next contract' }).click();
  await expect(page.locator('.build-head')).toContainText('Hard contract 2');
});

test('hard contracts stay locked until The Crown is done', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('CapacitorStorage.nightfab.save', s), seed(dock9));
  await page.goto('/');
  await page.getByRole('button', { name: 'Contracts', exact: true }).click();
  await page.getByRole('button', { name: 'Hard', exact: true }).click();
  await expect(page.locator('.contracts')).toContainText('Hard contracts open once');
});
