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
  // The first visit opens with a short scene, read line by line.
  const scene = page.getByRole('dialog', { name: 'Evening' });
  await expect(scene).toBeVisible();
  while (!(await page.getByRole('button', { name: 'Continue', exact: true }).isVisible())) await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(scene).toHaveCount(0);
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
  await expect(page.getByText('1 of 10 factories online')).toBeVisible();
  // Coming back: one line about where I was, and a button to continue.
  await expect(page.getByText('You were building Two feeds')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue Two feeds' })).toBeVisible();
  // The layout of the first factory is still there.
  await page.locator('.map-label', { hasText: 'First light' }).click();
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

test('hints: a nudge, then the key part, then a working factory that can be used', async ({ page }) => {
  await page.goto('/?level=d9-03');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Hint' }).click();
  await page.getByRole('button', { name: 'A nudge' }).click();
  await expect(page.locator('.hint-nudge')).toContainText('go around it');
  await page.getByRole('button', { name: 'Show a working factory' }).click();
  await page.getByRole('button', { name: 'Use this factory' }).click();
  await expect(page.locator('.stats')).toContainText('Space 14 tiles');
  await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByText('Order delivered')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.shift-line')).toContainText('Shift complete');
});

test('skipping a factory opens the next one on the map', async ({ page }) => {
  await page.goto('/?level=d9-01');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Hint' }).click();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'Build Two feeds' })).toBeVisible();
  await expect(page.locator('.map-label', { hasText: 'First light' })).toContainText('Skipped');
});

test('settings: vibration and sound switches, and a save file that can be exported and imported', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  // The skipped intro can be replayed from here.
  await expect(page.getByRole('button', { name: 'Evening' })).toBeVisible();
  for (const name of ['Vibration', 'Sound effects', 'Music']) {
    const sw = page.getByRole('switch', { name });
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
  }
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export save' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^nightfab-save-\d{4}-\d{2}-\d{2}\.json$/);
  // Import a save with one finished factory.
  const save = { version: 3, levels: { 'd9-01': { layout: [], completed: true, best: { speed: 17, cost: 14, space: 7 }, bestLayouts: {} } }, settings: { haptics: true }, lastLevel: null, credits: 99, shifts: 1 };
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import save' }).click();
  await (await chooser).setFiles({ name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(save)) });
  await page.locator('.info-panel').getByRole('button', { name: 'Import save' }).click();
  await expect(page.getByText('Save imported.')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('1 of 10 factories online')).toBeVisible();
  await expect(page.locator('.map-credits')).toContainText('99');
});

test('tray: tap a part then a tile places it; sliding the tray selects nothing; Erase twice clears the floor', async ({ page }) => {
  await page.goto('/?level=cr-10');
  // Tap then tap.
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  const p = await cellCenter(page, 2, 2);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.stats')).toContainText('Space 1 tiles');
  await expect(page.locator('.tool.selected')).toHaveAttribute('data-tool', 'rail');

  // A finger sliding across the tray is a scroll: no tool gets picked, nothing is dragged.
  const split = (await page.getByRole('button', { name: 'Split', exact: true }).boundingBox())!;
  await page.evaluate(({ x, y }) => {
    const b = document.elementFromPoint(x, y)!;
    const fire = (type: string, dx: number): void => {
      b.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x - dx, clientY: y, bubbles: true }));
    };
    fire('pointerdown', 0);
    for (let k = 1; k <= 6; k++) fire('pointermove', k * 15);
    fire('pointercancel', 90);
  }, { x: split.x + split.width / 2, y: split.y + split.height / 2 });
  await expect(page.locator('.tool.selected')).toHaveAttribute('data-tool', 'rail');
  await expect(page.locator('.stats')).toContainText('Space 1 tiles');

  // Erase tapped twice quickly: the floor is cleared, and Undo brings it back.
  await page.getByRole('button', { name: 'Erase' }).click();
  await page.getByRole('button', { name: 'Erase' }).click();
  await expect(page.locator('.stats')).toContainText('Space 0 tiles');
  await expect(page.locator('.lesson-bubble')).toContainText('Floor cleared.');
  await page.locator('.lesson-bubble').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.stats')).toContainText('Space 1 tiles');
});
