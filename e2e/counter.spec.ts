import { expect, test } from '@playwright/test';

test('the counter survives a reload', async ({ page }) => {
  await page.goto('/');
  const counter = page.getByTestId('counter');
  await expect(counter).toHaveText('0');

  const add = page.getByRole('button', { name: 'Add one' });
  await add.tap();
  await add.tap();
  await add.tap();
  await expect(counter).toHaveText('3');

  await page.reload();
  await expect(page.getByTestId('counter')).toHaveText('3');
});

test('buttons are at least 44 px and text at least 13 px', async ({ page }) => {
  await page.goto('/');
  for (const button of await page.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  const smallest = await page.evaluate(() =>
    Math.min(
      ...Array.from(document.querySelectorAll<HTMLElement>('body *'))
        .filter((node) => node.childNodes.length > 0 && node.textContent?.trim())
        .map((node) => parseFloat(getComputedStyle(node).fontSize)),
    ),
  );
  expect(smallest).toBeGreaterThanOrEqual(13);
});
