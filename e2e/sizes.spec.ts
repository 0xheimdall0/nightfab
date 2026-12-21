import { expect, test } from '@playwright/test';

for (const url of ['/', '/?level=d9-05']) {
test(`${url}: buttons are at least 44 px and text at least 13 px`, async ({ page }) => {
  await page.goto(url);
  for (const button of await page.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(44);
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
}

// The smallest supported iPhone (SE, 375 × 667): nothing spills sideways, buttons stay 44 px.
for (const url of ['/', '/?level=cr-10', '/?level=sp-07']) {
  test(`${url} at iPhone SE size: no sideways overflow`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(url);
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('body *'))
        .filter((n) => !n.closest('.tray, .map-scroll') && n.getBoundingClientRect().width > 0)
        .filter((n) => n.getBoundingClientRect().right > innerWidth + 1)
        .map((n) => n.className),
    );
    expect(wide).toEqual([]);
    for (const button of await page.getByRole('button').all()) {
      if (!(await button.isVisible())) continue;
      const box = await button.boundingBox();
      expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
  });
}
