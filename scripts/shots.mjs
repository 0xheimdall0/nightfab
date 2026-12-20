// Dev helper: screenshots at iPhone size of the running preview
// (npm run preview -- --host 127.0.0.1), and the app icon from assets/icon.svg.
// Usage: node scripts/shots.mjs [outDir]
import { mkdirSync, readFileSync } from 'node:fs';
import { webkit, devices } from '@playwright/test';

const out = process.argv[2] ?? 'test-results/shots';
mkdirSync(out, { recursive: true });
const base = 'http://127.0.0.1:4173/';
const browser = await webkit.launch();

const level5 = JSON.parse(readFileSync('levels/d9-05.json', 'utf8'));
const seeded = {
  version: 2,
  levels: { 'd9-05': { layout: level5.solutions[0].grid, completed: false, best: null, bestLayouts: {} } },
  settings: { haptics: true },
  lastLevel: 'd9-05',
};

async function phone(seed) {
  const ctx = await browser.newContext({ ...devices['iPhone 15'] });
  if (seed) {
    await ctx.addInitScript((s) => localStorage.setItem('CapacitorStorage.nightfab.save', s), JSON.stringify(seed));
  }
  return ctx.newPage();
}

let page = await phone(null);
await page.goto(base);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/home.png` });

page = await phone(null);
await page.goto(`${base}?level=d9-01`);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/build-empty.png` });

page = await phone(seeded);
await page.goto(`${base}?level=d9-05`);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/build-layout.png` });
await page.getByRole('button', { name: 'Run' }).click();
await page.waitForTimeout(6200);
await page.screenshot({ path: `${out}/build-running.png` });
await page.waitForTimeout(9000);
await page.screenshot({ path: `${out}/result.png` });

if (process.argv.includes('--icon')) {
  const iconCtx = await browser.newContext({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  const iconPage = await iconCtx.newPage();
  await iconPage.setContent(`<html><body style="margin:0">${readFileSync('assets/icon.svg', 'utf8')}</body></html>`);
  await iconPage.screenshot({ path: 'assets/icon-1024.png' });
}

await browser.close();
console.log('done');
