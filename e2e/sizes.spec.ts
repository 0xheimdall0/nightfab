import { expect, test } from '@playwright/test';

for (const url of ['/', '/?level=d9-05']) {
test(`${url}: buttons are at least 44 px and text at least 13 px`, async ({ page }) => {
  await page.goto(url);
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
}
