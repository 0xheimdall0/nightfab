import { expect, test, type Page } from '@playwright/test';

/** Centre of a floor cell in page coordinates (same maths as FloorView.resize). */
async function cellCenter(page: Page, c: number, r: number): Promise<{ x: number; y: number }> {
  const box = (await page.locator('canvas.floor').boundingBox())!;
  const tile = Math.floor(Math.min(box.width / 7, box.height / 8));
  const ox = Math.round((box.width - tile * 7) / 2);
  const oy = Math.round((box.height - tile * 8) / 2);
  return { x: box.x + ox + (c + 0.5) * tile, y: box.y + oy + (r + 0.5) * tile };
}

/** A finger drag through cell centres, sent as real touch pointer events. */
async function touchDrag(page: Page, cells: [number, number][]): Promise<void> {
  const points = [];
  for (const [c, r] of cells) points.push(await cellCenter(page, c, r));
  await page.evaluate((pts) => {
    const canvas = document.querySelector('canvas.floor')!;
    const fire = (type: string, p: { x: number; y: number }): void => {
      canvas.dispatchEvent(
        new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, button: 0 }),
      );
    };
    fire('pointerdown', pts[0]!);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      for (let k = 1; k <= 4; k++) fire('pointermove', { x: a.x + ((b.x - a.x) * k) / 4, y: a.y + ((b.y - a.y) * k) / 4 });
    }
    fire('pointerup', pts[pts.length - 1]!);
  }, points);
}

test('lay rails by touch, run, finish, and find it saved after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build First light' }).click();
  await expect(page.getByText('Dock 9, factory 1')).toBeVisible();

  // Source at (1,1) facing down, dock at (5,5). Draw from the source.
  await touchDrag(page, [
    [1, 1],
    [1, 2],
    [1, 3],
    [1, 4],
    [1, 5],
    [2, 5],
    [3, 5],
    [4, 5],
    [5, 5],
  ]);
  await expect(page.locator('.stats')).toContainText('Cost 14');
  await expect(page.locator('.stats')).toContainText('Space 7 tiles');

  // Undo and redo the whole stroke.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.stats')).toContainText('Space 0 tiles');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.locator('.stats')).toContainText('Space 7 tiles');

  await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByText('Order delivered')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.goal.met')).toHaveCount(3);
  await page.getByRole('button', { name: 'Next factory' }).click();
  await expect(page.getByText('Dock 9, factory 2')).toBeVisible();

  await page.reload();
  await expect(page.getByText('1 of 5 factories online')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Build Two feeds' })).toBeVisible();
  // The layout of the first factory is still there.
  await page.getByRole('button', { name: /First light/ }).click();
  await expect(page.locator('.stats')).toContainText('Space 7 tiles');
});

test('a wrong piece pauses the run with one plain sentence', async ({ page }) => {
  await page.goto('/?level=d9-03');
  // Rails without the tint: raw cores reach a dock that wants magenta.
  await touchDrag(page, [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0],
    [4, 1],
    [4, 2],
    [4, 3],
    [3, 3],
    [2, 3],
    [1, 3],
    [0, 3],
    [0, 4],
    [0, 5],
    [0, 6],
    [0, 7],
  ]);
  await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.locator('.toast')).toHaveText('This core is still untinted', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
});

test('tap a tray machine then a rail to put it on the line', async ({ page }) => {
  await page.goto('/?level=d9-03');
  await touchDrag(page, [
    [1, 0],
    [2, 0],
  ]);
  await page.getByRole('button', { name: 'Tint magenta' }).click();
  const p = await cellCenter(page, 1, 0);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.stats')).toContainText('Cost 22');
});

test('the floor is drawn as soon as a level opens, and after a resize', async ({ page }) => {
  await page.goto('/?level=d9-01');
  const floorDrawn = (): Promise<boolean> =>
    page.evaluate(() => {
      // Copy the floor canvas and look for tile pixels (non-transparent) in a corner tile.
      const c = document.querySelector<HTMLCanvasElement>('canvas.floor')!;
      const copy = document.createElement('canvas');
      copy.width = c.width;
      copy.height = c.height;
      const ctx = copy.getContext('2d')!;
      ctx.drawImage(c, 0, 0);
      const tile = Math.floor(Math.min(c.width / 7, c.height / 8));
      const ox = Math.round((c.width - tile * 7) / 2);
      const oy = Math.round((c.height - tile * 8) / 2);
      const px = ctx.getImageData(ox + tile * 6.5, oy + tile * 7.5, 1, 1).data;
      return px[3]! > 0;
    });
  await expect.poll(floorDrawn).toBe(true);
  // A resize to the same size (as a ResizeObserver does on start) must not blank it.
  await page.setViewportSize({ width: 393, height: 600 });
  await page.setViewportSize({ width: 393, height: 659 });
  await page.waitForTimeout(300);
  expect(await floorDrawn()).toBe(true);
});
